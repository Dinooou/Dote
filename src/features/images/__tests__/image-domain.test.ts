import { describe, expect, it } from '@jest/globals';
import type { FolderRecord } from '@/features/folders/types';
import {
  MAX_MAIN_IMAGE_DIMENSION,
  MAX_THUMB_IMAGE_DIMENSION,
  buildImageMoveFolderOptions,
  computeEffectiveImageUpdatedAt,
  computeResizeTarget,
  deriveDefaultImageName,
  formatFileSize,
  validateImageName,
} from '../image-domain';

describe('Domínio de imagens: redimensionamento proporcional, nomes e Última alteração (RF03, RF07, RF11, RNF03)', () => {
  it('nunca faz upscale de imagens já menores ou iguais ao limite', () => {
    expect(computeResizeTarget(1280, 720, MAX_MAIN_IMAGE_DIMENSION)).toBeNull();
    expect(computeResizeTarget(2000, 1500, MAX_MAIN_IMAGE_DIMENSION)).toBeNull();
    expect(computeResizeTarget(320, 400, MAX_THUMB_IMAGE_DIMENSION)).toBeNull();
  });

  it('fixa height em fotos retrato de caderno e width em fotos paisagem/quadradas', () => {
    // Foto retrato 12 MP de celular (3024 x 4032) -> limita height em 2000 e 400
    expect(computeResizeTarget(3024, 4032, MAX_MAIN_IMAGE_DIMENSION)).toEqual({
      height: 2000,
    });
    expect(computeResizeTarget(1500, 2000, MAX_THUMB_IMAGE_DIMENSION)).toEqual({
      height: 400,
    });

    // Foto paisagem de quadro branco (4032 x 3024) -> limita width em 2000
    expect(computeResizeTarget(4032, 3024, MAX_MAIN_IMAGE_DIMENSION)).toEqual({
      width: 2000,
    });
    expect(computeResizeTarget(3000, 3000, MAX_MAIN_IMAGE_DIMENSION)).toEqual({
      width: 2000,
    });

    // Fallback seguro caso o navegador não informe dimensões prévias
    expect(
      computeResizeTarget(undefined, undefined, MAX_MAIN_IMAGE_DIMENSION),
    ).toEqual({ width: 2000 });
  });

  it('deriva nomes amigáveis sem extensão e substitui UUIDs temporários de câmera', () => {
    const fixedDate = new Date(2026, 11, 10, 19, 5, 0);

    expect(deriveDefaultImageName('Lista_Integrais_01.jpeg', 0, fixedDate)).toBe(
      'Lista_Integrais_01',
    );

    // UUID temporário gerado por cache nativo de câmera vira nome legível com data/hora
    expect(
      deriveDefaultImageName(
        '8f14e45f-ceea-467f-a8f7-1029384756ab.jpg',
        0,
        fixedDate,
      ),
    ).toBe('Anotação 10-12 às 19h05');

    // Segundo item em importação múltipla sem nome recebe sufixo (2)
    expect(deriveDefaultImageName(null, 1, fixedDate)).toBe(
      'Anotação 10-12 às 19h05 (2)',
    );
  });

  it('valida nomes de imagem entre 1 e 200 caracteres', () => {
    expect(validateImageName('   ').isValid).toBe(false);
    expect(validateImageName('x'.repeat(201)).isValid).toBe(false);
    expect(validateImageName('  Caderno Aula 3  ')).toEqual({
      isValid: true,
      normalizedName: 'Caderno Aula 3',
      errorMessage: null,
    });
  });

  it('calcula Última alteração da imagem considerando o máximo entre imagem e desenho ativo (RF11)', () => {
    // Desenho mais recente que a imagem
    expect(
      computeEffectiveImageUpdatedAt({
        imageUpdatedAt: '2026-12-10T18:00:00.000Z',
        annotationUpdatedAt: '2026-12-10T19:15:00.000Z',
        annotationDeletedAt: null,
      }),
    ).toBe('2026-12-10T19:15:00.000Z');

    // Desenho excluído é ignorado
    expect(
      computeEffectiveImageUpdatedAt({
        imageUpdatedAt: '2026-12-10T18:00:00.000Z',
        annotationUpdatedAt: '2026-12-10T19:15:00.000Z',
        annotationDeletedAt: '2026-12-10T19:20:00.000Z',
      }),
    ).toBe('2026-12-10T18:00:00.000Z');

    // Imagem renomeada depois do último desenho
    expect(
      computeEffectiveImageUpdatedAt({
        imageUpdatedAt: '2026-12-10T20:00:00.000Z',
        annotationUpdatedAt: '2026-12-10T19:15:00.000Z',
        annotationDeletedAt: null,
      }),
    ).toBe('2026-12-10T20:00:00.000Z');
  });

  it('formata tamanho de arquivo e monta destinos de movimentação desabilitando apenas a pasta atual', () => {
    expect(formatFileSize(358400)).toBe('350 KB');
    expect(formatFileSize(1572864)).toBe('1,5 MB');

    const folders: FolderRecord[] = [
      {
        id: 'f1',
        ownerId: 'u1',
        parentId: null,
        name: 'Faculdade',
        createdAt: '2026-12-10T10:00:00.000Z',
        updatedAt: '2026-12-10T10:00:00.000Z',
        deletedAt: null,
      },
      {
        id: 'f2',
        ownerId: 'u1',
        parentId: 'f1',
        name: 'Cálculo II',
        createdAt: '2026-12-10T10:00:00.000Z',
        updatedAt: '2026-12-10T10:00:00.000Z',
        deletedAt: null,
      },
    ];

    const opts = buildImageMoveFolderOptions(folders, 'f2');
    expect(opts).toHaveLength(2);
    expect(opts[0]?.id).toBe('f1');
    expect(opts[0]?.disabled).toBe(false);
    expect(opts[1]?.id).toBe('f2');
    expect(opts[1]?.disabled).toBe(true);
  });
});
