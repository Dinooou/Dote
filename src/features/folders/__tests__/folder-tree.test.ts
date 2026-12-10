import { describe, expect, it } from '@jest/globals';
import {
  buildFolderBreadcrumbs,
  buildFolderListItems,
  buildMoveCandidates,
  canMoveFolderToTarget,
  collectDescendantFolderIds,
  computeEffectiveFolderTimestamps,
  validateFolderName,
} from '../folder-tree';
import type { FolderRecord } from '../types';

const OWNER = '11111111-2222-4333-8444-555555555555';

function makeFolder(
  overrides: Partial<FolderRecord> & { id: string; name: string },
): FolderRecord {
  return {
    id: overrides.id,
    ownerId: overrides.ownerId ?? OWNER,
    parentId: overrides.parentId ?? null,
    name: overrides.name,
    createdAt: overrides.createdAt ?? '2026-12-10T10:00:00.000Z',
    updatedAt: overrides.updatedAt ?? '2026-12-10T10:00:00.000Z',
    deletedAt: overrides.deletedAt ?? null,
  };
}

describe('Domínio de pastas: validação, anti-ciclo, breadcrumbs e Última alteração (RF02, RF11)', () => {
  it('valida nomes de pastas entre 1 e 120 caracteres após trim', () => {
    expect(validateFolderName('   ').isValid).toBe(false);
    expect(validateFolderName('a'.repeat(121)).isValid).toBe(false);

    const valid = validateFolderName('  Cálculo II  ');
    expect(valid.isValid).toBe(true);
    expect(valid.normalizedName).toBe('Cálculo II');
  });

  it('coleta descendentes em múltiplos níveis e impede ciclos ao mover pastas (RF02)', () => {
    const folders: FolderRecord[] = [
      makeFolder({ id: 'faculdade', name: 'Faculdade', parentId: null }),
      makeFolder({ id: 'calculo2', name: 'Cálculo II', parentId: 'faculdade' }),
      makeFolder({ id: 'provas', name: 'Provas', parentId: 'calculo2' }),
      makeFolder({ id: 'p1', name: 'P1', parentId: 'provas' }),
      makeFolder({ id: 'pessoal', name: 'Pessoal', parentId: null }),
      makeFolder({
        id: 'excluida',
        name: 'Excluída',
        parentId: 'faculdade',
        deletedAt: '2026-12-10T11:00:00.000Z',
      }),
    ];

    const descendants = collectDescendantFolderIds(folders, 'faculdade');
    expect([...descendants].sort()).toEqual(['calculo2', 'p1', 'provas']);

    // Bloqueia mover para si mesma
    expect(canMoveFolderToTarget(folders, 'faculdade', 'faculdade').allowed).toBe(
      false,
    );

    // Bloqueia mover para filha direta ou neta/bisneta (ciclo!)
    expect(canMoveFolderToTarget(folders, 'faculdade', 'calculo2').allowed).toBe(
      false,
    );
    expect(canMoveFolderToTarget(folders, 'faculdade', 'p1').allowed).toBe(
      false,
    );

    // Bloqueia mover para o mesmo pai onde já está
    expect(canMoveFolderToTarget(folders, 'calculo2', 'faculdade').allowed).toBe(
      false,
    );

    // Permite mover subpasta profunda para a raiz ou para outro ramo independente
    expect(canMoveFolderToTarget(folders, 'provas', null).allowed).toBe(true);
    expect(canMoveFolderToTarget(folders, 'provas', 'pessoal').allowed).toBe(
      true,
    );

    // Verifica lista de candidatos de movimentação com flags disabled coerentes
    const candidates = buildMoveCandidates(folders, 'faculdade');
    const byId = new Map(candidates.map((c) => [c.id, c]));
    expect(byId.get('faculdade')?.disabled).toBe(true);
    expect(byId.get('p1')?.disabled).toBe(true);
    expect(byId.get('pessoal')?.disabled).toBe(false);
  });

  it('constrói a trilha de breadcrumbs da raiz até a subpasta atual', () => {
    const folders: FolderRecord[] = [
      makeFolder({ id: 'faculdade', name: 'Faculdade', parentId: null }),
      makeFolder({ id: 'calculo2', name: 'Cálculo II', parentId: 'faculdade' }),
      makeFolder({ id: 'provas', name: 'Provas', parentId: 'calculo2' }),
    ];

    expect(buildFolderBreadcrumbs(folders, 'provas')).toEqual([
      { id: 'faculdade', name: 'Faculdade' },
      { id: 'calculo2', name: 'Cálculo II' },
      { id: 'provas', name: 'Provas' },
    ]);
  });

  it('propaga recursivamente a Última alteração de subpastas, imagens e desenhos até a pasta raiz (RF11)', () => {
    const folders: FolderRecord[] = [
      makeFolder({
        id: 'faculdade',
        name: 'Faculdade',
        parentId: null,
        updatedAt: '2026-12-10T10:00:00.000Z',
      }),
      makeFolder({
        id: 'calculo2',
        name: 'Cálculo II',
        parentId: 'faculdade',
        updatedAt: '2026-12-10T11:00:00.000Z',
      }),
      makeFolder({
        id: 'listas',
        name: 'Listas',
        parentId: 'calculo2',
        updatedAt: '2026-12-10T12:00:00.000Z',
      }),
      makeFolder({
        id: 'fisica',
        name: 'Física I',
        parentId: 'faculdade',
        updatedAt: '2026-12-10T10:30:00.000Z',
      }),
    ];

    const images = [
      {
        id: 'img-1',
        folderId: 'listas',
        updatedAt: '2026-12-10T14:00:00.000Z',
        deletedAt: null,
      },
      {
        id: 'img-deletada',
        folderId: 'fisica',
        updatedAt: '2026-12-10T23:59:00.000Z',
        deletedAt: '2026-12-10T23:59:00.000Z',
      },
    ];

    const annotations = [
      {
        id: 'ann-1',
        imageId: 'img-1',
        // O estudante fez um rabisco às 18:45 na imagem dentro de Faculdade > Cálculo II > Listas
        updatedAt: '2026-12-10T18:45:00.000Z',
        deletedAt: null,
      },
    ];

    const effective = computeEffectiveFolderTimestamps({
      folders,
      images,
      annotations,
    });

    // O rabisco às 18:45 deve subir para Listas, Cálculo II e Faculdade!
    expect(effective.get('listas')).toBe('2026-12-10T18:45:00.000Z');
    expect(effective.get('calculo2')).toBe('2026-12-10T18:45:00.000Z');
    expect(effective.get('faculdade')).toBe('2026-12-10T18:45:00.000Z');

    // Física I não foi afetada pelo rabisco em Cálculo II nem pela imagem já excluída
    expect(effective.get('fisica')).toBe('2026-12-10T10:30:00.000Z');

    // Listagem dos filhos de Faculdade vem ordenada em pt-BR e com contagem de subpastas
    const childrenOfFaculdade = buildFolderListItems({
      folders,
      parentId: 'faculdade',
      images,
      annotations,
    });
    expect(childrenOfFaculdade.map((f) => f.name)).toEqual([
      'Cálculo II',
      'Física I',
    ]);
    expect(childrenOfFaculdade[0]?.directSubfolderCount).toBe(1);
    expect(childrenOfFaculdade[0]?.effectiveUpdatedAt).toBe(
      '2026-12-10T18:45:00.000Z',
    );
  });
});
