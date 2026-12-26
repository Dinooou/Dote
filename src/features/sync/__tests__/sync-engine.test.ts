import { describe, expect, it } from '@jest/globals';
import { createEmptyStrokesPayload } from '@/core/supabase/database.types';
import {
  computeBackoffDelayMs,
  deriveSyncVisualStatus,
  runSyncCycle,
  sortFoldersTopologically,
} from '../sync-algorithms';
import type {
  OutboxEntry,
  SyncAnnotationRow,
  SyncEntityType,
  SyncFolderRow,
  SyncImageRow,
  SyncLocalStore,
  SyncMetaKey,
  SyncOutboxOperation,
  SyncRemoteTransport,
} from '../types';

const OWNER_ID = 'user-1111-2222-3333-4444';

/**
 * Implementação em memória de `SyncLocalStore` + `SyncRemoteTransport` para testar
 * deterministicamente todo o protocolo de sincronização da Fase 6 (RNF07).
 */
function createFakeSyncHarness() {
  let seqCounter = 1;
  let serverClockCounter = 1;
  const nextServerIso = () => {
    const sec = String(serverClockCounter++).padStart(2, '0');
    return `2026-12-26T22:00:${sec}.000Z`;
  };

  const localFolders = new Map<string, SyncFolderRow>();
  const localImages = new Map<string, SyncImageRow>();
  const localAnnotations = new Map<string, SyncAnnotationRow>();
  const outbox: OutboxEntry[] = [];
  const meta = new Map<string, string>();

  const remoteFolders = new Map<string, SyncFolderRow>();
  const remoteImages = new Map<string, SyncImageRow>();
  const remoteAnnotations = new Map<string, SyncAnnotationRow>();
  const storageObjects = new Set<string>();
  const operationLog: string[] = [];

  let failNextImageUpsert = false;
  let triggerCycleOnFolderId: string | null = null;

  const enqueue = (
    entityType: SyncEntityType,
    entityId: string,
    operation: SyncOutboxOperation = 'UPSERT',
  ) => {
    for (let i = outbox.length - 1; i >= 0; i -= 1) {
      const item = outbox[i]!;
      if (
        item.entityType === entityType &&
        item.entityId === entityId &&
        item.operation === operation
      ) {
        outbox.splice(i, 1);
      }
    }
    outbox.push({
      seq: seqCounter++,
      ownerId: OWNER_ID,
      entityType,
      entityId,
      operation,
      attempts: 0,
      lastError: null,
      createdAt: '2026-12-26T21:59:00.000Z',
    });
  };

  const store: SyncLocalStore = {
    async listOutbox(ownerId) {
      return outbox
        .filter((e) => e.ownerId === ownerId)
        .sort((a, b) => a.seq - b.seq);
    },
    async countOutbox(ownerId) {
      return outbox.filter((e) => e.ownerId === ownerId).length;
    },
    async removeOutboxSeq(seq) {
      const idx = outbox.findIndex((e) => e.seq === seq);
      if (idx >= 0) {
        outbox.splice(idx, 1);
      }
    },
    async removeOutboxForEntity({ ownerId, entityType, entityId, operation }) {
      for (let i = outbox.length - 1; i >= 0; i -= 1) {
        const e = outbox[i]!;
        if (
          e.ownerId === ownerId &&
          e.entityType === entityType &&
          e.entityId === entityId &&
          (!operation || e.operation === operation)
        ) {
          outbox.splice(i, 1);
        }
      }
    },
    async recordOutboxError(seq, errorMessage) {
      const item = outbox.find((e) => e.seq === seq);
      if (item) {
        item.attempts += 1;
        item.lastError = errorMessage;
      }
    },
    async getMeta(ownerId, key: SyncMetaKey) {
      return meta.get(`${ownerId}:${key}`) ?? null;
    },
    async setMeta(ownerId, key: SyncMetaKey, value: string) {
      meta.set(`${ownerId}:${key}`, value);
    },
    async getLocalFolder(_, id) {
      return localFolders.get(id) ?? null;
    },
    async getLocalImage(_, id) {
      return localImages.get(id) ?? null;
    },
    async getLocalAnnotation(_, id) {
      return localAnnotations.get(id) ?? null;
    },
    async getLocalAnnotationByImageId(_, imageId) {
      for (const ann of localAnnotations.values()) {
        if (ann.imageId === imageId) {
          return ann;
        }
      }
      return null;
    },
    async markFolderSynced(_, id, serverUpdatedAt, overrideParent, overrideDel) {
      const cur = localFolders.get(id);
      if (cur) {
        localFolders.set(id, {
          ...cur,
          updatedAt: serverUpdatedAt,
          parentId:
            overrideParent !== undefined ? overrideParent : cur.parentId,
          deletedAt: overrideDel !== undefined ? overrideDel : cur.deletedAt,
        });
      }
    },
    async markImageStorageUploaded(_, id) {
      const cur = localImages.get(id);
      if (cur) {
        localImages.set(id, { ...cur, storageUploaded: true });
      }
    },
    async markImageSynced(_, id, serverUpdatedAt) {
      const cur = localImages.get(id);
      if (cur) {
        localImages.set(id, {
          ...cur,
          storageUploaded: true,
          updatedAt: serverUpdatedAt,
        });
      }
    },
    async applyTerminalImageDeletion(_, imageId, deletedAt) {
      const cur = localImages.get(imageId);
      if (cur) {
        localImages.set(imageId, {
          ...cur,
          deletedAt,
          updatedAt: deletedAt,
          localUri: null,
          localThumbUri: null,
        });
      }
      for (const [annId, ann] of localAnnotations.entries()) {
        if (ann.imageId === imageId) {
          localAnnotations.set(annId, {
            ...ann,
            deletedAt,
            updatedAt: deletedAt,
          });
        }
      }
    },
    async markAnnotationSynced(_, id, serverUpdatedAt) {
      const cur = localAnnotations.get(id);
      if (cur) {
        localAnnotations.set(id, { ...cur, updatedAt: serverUpdatedAt });
      }
    },
    async applyTerminalAnnotationDeletionByImage(_, imageId, deletedAt) {
      for (const [annId, ann] of localAnnotations.entries()) {
        if (ann.imageId === imageId) {
          localAnnotations.set(annId, {
            ...ann,
            deletedAt,
            updatedAt: deletedAt,
          });
        }
      }
    },
    async applyPulledFolder(row) {
      localFolders.set(row.id, { ...row });
    },
    async applyPulledImage(row) {
      const existing = localImages.get(row.id);
      localImages.set(row.id, {
        ...row,
        localUri: row.deletedAt ? null : (existing?.localUri ?? null),
        localThumbUri: row.deletedAt ? null : (existing?.localThumbUri ?? null),
      });
    },
    async applyPulledAnnotation(row) {
      localAnnotations.set(row.id, { ...row });
    },
    async listImagesMissingThumbCache(ownerId, limit) {
      return [...localImages.values()]
        .filter(
          (i) =>
            i.ownerId === ownerId &&
            i.deletedAt === null &&
            i.localThumbUri === null,
        )
        .slice(0, limit);
    },
    async listImagesMissingFullCache(ownerId, limit) {
      return [...localImages.values()]
        .filter(
          (i) =>
            i.ownerId === ownerId && i.deletedAt === null && i.localUri === null,
        )
        .slice(0, limit);
    },
    async saveCachedImageUri({ imageId, kind, localFileUri }) {
      const cur = localImages.get(imageId);
      if (cur) {
        localImages.set(
          imageId,
          kind === 'thumb'
            ? { ...cur, localThumbUri: localFileUri }
            : { ...cur, localUri: localFileUri },
        );
      }
    },
  };

  const transport: SyncRemoteTransport = {
    async fetchRemoteFolderById(_, id) {
      return remoteFolders.get(id) ?? null;
    },
    async fetchRemoteImageById(_, id) {
      return remoteImages.get(id) ?? null;
    },
    async upsertFolder(row) {
      if (triggerCycleOnFolderId === row.id && row.parentId !== null) {
        const cycleErr = new Error(
          'Ciclo detectado na hierarquia de pastas (prevent_folder_cycle).',
        );
        (cycleErr as Error & { code: string }).code = '23514';
        throw cycleErr;
      }
      if (row.parentId && !remoteFolders.has(row.parentId)) {
        throw new Error(
          `Violação de FK: pasta pai ${row.parentId} ainda não existe no Postgres!`,
        );
      }
      const ts = nextServerIso();
      remoteFolders.set(row.id, { ...row, updatedAt: ts });
      operationLog.push(`upsertFolder:${row.id}`);
      return { updatedAt: ts };
    },
    async upsertImage(row) {
      if (failNextImageUpsert) {
        failNextImageUpsert = false;
        throw new Error('Falha temporária de rede 503');
      }
      if (!remoteFolders.has(row.folderId)) {
        throw new Error(`Violação de FK: pasta ${row.folderId} inexistente!`);
      }
      const ts = nextServerIso();
      remoteImages.set(row.id, { ...row, updatedAt: ts });
      operationLog.push(`upsertImage:${row.id}`);
      return { updatedAt: ts };
    },
    async upsertAnnotation(row) {
      if (!remoteImages.has(row.imageId)) {
        throw new Error(`Violação de FK: imagem ${row.imageId} inexistente!`);
      }
      const ts = nextServerIso();
      remoteAnnotations.set(row.id, { ...row, updatedAt: ts });
      operationLog.push(`upsertAnnotation:${row.id}`);
      return { updatedAt: ts };
    },
    async uploadImageBinaries(row) {
      storageObjects.add(row.storagePath);
      storageObjects.add(row.thumbPath);
      operationLog.push(`uploadBinaries:${row.id}`);
    },
    async deleteStorageObjects(paths) {
      for (const p of paths) {
        storageObjects.delete(p);
      }
      operationLog.push(`deleteStorage:${paths.join(',')}`);
    },
    async pullFoldersSince(ownerId, cursor, limit) {
      return [...remoteFolders.values()]
        .filter(
          (r) => r.ownerId === ownerId && (!cursor || r.updatedAt >= cursor),
        )
        .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
        .slice(0, limit);
    },
    async pullImagesSince(ownerId, cursor, limit) {
      return [...remoteImages.values()]
        .filter(
          (r) => r.ownerId === ownerId && (!cursor || r.updatedAt >= cursor),
        )
        .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
        .slice(0, limit);
    },
    async pullAnnotationsSince(ownerId, cursor, limit) {
      return [...remoteAnnotations.values()]
        .filter(
          (r) => r.ownerId === ownerId && (!cursor || r.updatedAt >= cursor),
        )
        .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
        .slice(0, limit);
    },
    async downloadStorageObjectToCache({ imageId, kind }) {
      return `file:///cache/${imageId}_${kind}.jpg`;
    },
  };

  return {
    store,
    transport,
    localFolders,
    localImages,
    localAnnotations,
    remoteFolders,
    remoteImages,
    remoteAnnotations,
    storageObjects,
    outbox,
    operationLog,
    enqueue,
    setFailNextImageUpsert: (v: boolean) => {
      failNextImageUpsert = v;
    },
    setTriggerCycleOnFolderId: (id: string | null) => {
      triggerCycleOnFolderId = id;
    },
  };
}

describe('Fase 6 — Motor de Sincronização Offline-First (RF08, RF09, RNF02, RNF07)', () => {
  it('ordena pastas topologicamente (pais sempre antes de filhos) mesmo quando a fila está invertida', () => {
    const inverted = [
      { id: 'neta', parentId: 'filha' },
      { id: 'filha', parentId: 'raiz' },
      { id: 'raiz', parentId: null },
    ];
    const sorted = sortFoldersTopologically(inverted);
    expect(sorted.map((f) => f.id)).toEqual(['raiz', 'filha', 'neta']);
  });

  it('deriva corretamente os 4 estados do indicador RF09 e o backoff exponencial limitado a 60s', () => {
    expect(
      deriveSyncVisualStatus({
        isOnline: false,
        isSyncing: false,
        pendingCount: 3,
        lastError: 'timeout',
      }),
    ).toBe('offline');

    expect(
      deriveSyncVisualStatus({
        isOnline: true,
        isSyncing: true,
        pendingCount: 2,
        lastError: 'erro anterior',
      }),
    ).toBe('pending');

    expect(
      deriveSyncVisualStatus({
        isOnline: true,
        isSyncing: false,
        pendingCount: 1,
        lastError: 'Falha 503',
      }),
    ).toBe('error');

    expect(
      deriveSyncVisualStatus({
        isOnline: true,
        isSyncing: false,
        pendingCount: 2,
        lastError: null,
      }),
    ).toBe('pending');

    expect(
      deriveSyncVisualStatus({
        isOnline: true,
        isSyncing: false,
        pendingCount: 0,
        lastError: null,
      }),
    ).toBe('synced');

    expect(computeBackoffDelayMs(1)).toBe(2_000);
    expect(computeBackoffDelayMs(3)).toBe(8_000);
    expect(computeBackoffDelayMs(9)).toBe(60_000);
  });

  it('sincroniza criação offline completa (pasta mãe renomeada depois da subpasta + foto + desenho) e tolera falha no meio sem duplicar', async () => {
    const h = createFakeSyncHarness();

    // Usuário cria Faculdade -> Cálculo II -> renomeia Faculdade (invertendo o seq da outbox!)
    h.localFolders.set('f-facul', {
      id: 'f-facul',
      ownerId: OWNER_ID,
      parentId: null,
      name: 'Faculdade 2026',
      createdAt: '2026-12-26T21:00:00.000Z',
      updatedAt: '2026-12-26T21:02:00.000Z',
      deletedAt: null,
    });
    h.localFolders.set('f-calc', {
      id: 'f-calc',
      ownerId: OWNER_ID,
      parentId: 'f-facul',
      name: 'Cálculo II',
      createdAt: '2026-12-26T21:01:00.000Z',
      updatedAt: '2026-12-26T21:01:00.000Z',
      deletedAt: null,
    });
    // Enfileira subpasta ANTES da pasta mãe (simulando coalescência após renomear a pasta mãe)
    h.enqueue('folder', 'f-calc', 'UPSERT');
    h.enqueue('folder', 'f-facul', 'UPSERT');

    // Importa foto offline dentro de Cálculo II
    h.localImages.set('img-1', {
      id: 'img-1',
      ownerId: OWNER_ID,
      folderId: 'f-calc',
      name: 'Integrais',
      storagePath: `${OWNER_ID}/img-1.jpg`,
      thumbPath: `${OWNER_ID}/img-1_thumb.jpg`,
      localUri: 'file:///local/img-1.jpg',
      localThumbUri: 'file:///local/img-1_thumb.jpg',
      storageUploaded: false,
      width: 1600,
      height: 2000,
      sizeBytes: 320000,
      createdAt: '2026-12-26T21:03:00.000Z',
      updatedAt: '2026-12-26T21:03:00.000Z',
      deletedAt: null,
    });
    h.enqueue('image', 'img-1', 'UPSERT');

    // Desenha anotação offline
    const payload = createEmptyStrokesPayload();
    h.localAnnotations.set('ann-1', {
      id: 'ann-1',
      ownerId: OWNER_ID,
      imageId: 'img-1',
      strokes: payload,
      createdAt: '2026-12-26T21:04:00.000Z',
      updatedAt: '2026-12-26T21:04:00.000Z',
      deletedAt: null,
    });
    h.enqueue('annotation', 'ann-1', 'UPSERT');

    // Simula queda de rede exatamente no meio do ciclo (ao gravar a imagem no Postgres)
    h.setFailNextImageUpsert(true);
    await expect(
      runSyncCycle({
        ownerId: OWNER_ID,
        store: h.store,
        transport: h.transport,
      }),
    ).rejects.toThrow('Falha temporária de rede 503');

    // As duas pastas já subiram na ordem topológica correta (f-facul antes de f-calc) e saíram da outbox!
    expect(h.operationLog.slice(0, 2)).toEqual([
      'upsertFolder:f-facul',
      'upsertFolder:f-calc',
    ]);
    expect(h.outbox.map((e) => e.entityId)).toEqual(['img-1', 'ann-1']);
    expect(h.outbox[0]?.attempts).toBe(1);

    // Retomada após a internet estabilizar: retoma de img-1 sem reenviar as pastas!
    const resumed = await runSyncCycle({
      ownerId: OWNER_ID,
      store: h.store,
      transport: h.transport,
    });
    expect(resumed.pushedCount).toBe(2);
    expect(h.outbox).toHaveLength(0);
    expect(h.remoteImages.has('img-1')).toBe(true);
    expect(h.remoteAnnotations.has('ann-1')).toBe(true);
    expect(h.storageObjects.has(`${OWNER_ID}/img-1.jpg`)).toBe(true);
  });

  it('aplica Delete-Wins quando imagem existente já foi excluída na Web, mas RESGATA foto nova capturada offline em pasta excluída', async () => {
    const h = createFakeSyncHarness();

    // Caso A: Imagem já existente foi excluída na Web, mas usuário rabiscou/renomeou offline
    h.remoteFolders.set('f-1', {
      id: 'f-1',
      ownerId: OWNER_ID,
      parentId: null,
      name: 'Física',
      createdAt: '2026-12-26T20:00:00.000Z',
      updatedAt: '2026-12-26T20:00:00.000Z',
      deletedAt: null,
    });
    h.localFolders.set('f-1', { ...h.remoteFolders.get('f-1')! });

    h.remoteImages.set('img-deleted', {
      id: 'img-deleted',
      ownerId: OWNER_ID,
      folderId: 'f-1',
      name: 'Foto Antiga',
      storagePath: `${OWNER_ID}/img-deleted.jpg`,
      thumbPath: `${OWNER_ID}/img-deleted_thumb.jpg`,
      localUri: null,
      localThumbUri: null,
      storageUploaded: true,
      width: 1000,
      height: 1000,
      sizeBytes: 100000,
      createdAt: '2026-12-26T20:01:00.000Z',
      updatedAt: '2026-12-26T21:10:00.000Z',
      deletedAt: '2026-12-26T21:10:00.000Z',
    });
    h.localImages.set('img-deleted', {
      ...h.remoteImages.get('img-deleted')!,
      name: 'Renomeada Offline',
      deletedAt: null,
      localUri: 'file:///local/old.jpg',
    });
    h.enqueue('image', 'img-deleted', 'UPSERT');

    // Caso B: Pasta `f-excluida-web` foi excluída na Web, mas o aluno tirou uma FOTO NOVA offline dentro dela!
    h.remoteFolders.set('f-excluida-web', {
      id: 'f-excluida-web',
      ownerId: OWNER_ID,
      parentId: null,
      name: 'Química',
      createdAt: '2026-12-26T20:00:00.000Z',
      updatedAt: '2026-12-26T21:05:00.000Z',
      deletedAt: '2026-12-26T21:05:00.000Z',
    });
    h.localFolders.set('f-excluida-web', {
      ...h.remoteFolders.get('f-excluida-web')!,
      deletedAt: null,
    });
    h.localImages.set('img-nova-aula', {
      id: 'img-nova-aula',
      ownerId: OWNER_ID,
      folderId: 'f-excluida-web',
      name: 'Quadro da Aula',
      storagePath: `${OWNER_ID}/img-nova-aula.jpg`,
      thumbPath: `${OWNER_ID}/img-nova-aula_thumb.jpg`,
      localUri: 'file:///local/nova.jpg',
      localThumbUri: 'file:///local/nova_thumb.jpg',
      storageUploaded: false, // foto inédita ainda não enviada!
      width: 1800,
      height: 1200,
      sizeBytes: 250000,
      createdAt: '2026-12-26T21:15:00.000Z',
      updatedAt: '2026-12-26T21:15:00.000Z',
      deletedAt: null,
    });
    h.enqueue('image', 'img-nova-aula', 'UPSERT');

    await runSyncCycle({
      ownerId: OWNER_ID,
      store: h.store,
      transport: h.transport,
    });

    // Caso A: Delete-Wins marcou `img-deleted` como excluída localmente e limpou seu arquivo
    expect(h.localImages.get('img-deleted')?.deletedAt).not.toBeNull();
    expect(h.localImages.get('img-deleted')?.localUri).toBeNull();

    // Caso B: Pasta `Química` foi reativada e `img-nova-aula` foi salva com segurança no servidor!
    expect(h.remoteFolders.get('f-excluida-web')?.deletedAt).toBeNull();
    expect(h.remoteImages.get('img-nova-aula')?.deletedAt).toBeNull();
    expect(h.storageObjects.has(`${OWNER_ID}/img-nova-aula.jpg`)).toBe(true);
  });

  it('auto-cura ciclo cruzado de pastas (Conflito #5) movendo para a Raiz e baixa miniaturas em cache no PULL', async () => {
    const h = createFakeSyncHarness();

    h.remoteFolders.set('f-b', {
      id: 'f-b',
      ownerId: OWNER_ID,
      parentId: 'f-a',
      name: 'Pasta B',
      createdAt: '2026-12-26T20:00:00.000Z',
      updatedAt: '2026-12-26T21:00:00.000Z',
      deletedAt: null,
    });
    // Localmente o usuário moveu A para dentro de B offline (criando ciclo A <-> B no servidor)
    h.localFolders.set('f-a', {
      id: 'f-a',
      ownerId: OWNER_ID,
      parentId: 'f-b',
      name: 'Pasta A',
      createdAt: '2026-12-26T20:00:00.000Z',
      updatedAt: '2026-12-26T21:01:00.000Z',
      deletedAt: null,
    });
    h.enqueue('folder', 'f-a', 'UPSERT');
    h.setTriggerCycleOnFolderId('f-a');

    // Também existe uma imagem criada na Web esperando PULL + download de miniatura
    h.remoteImages.set('img-web', {
      id: 'img-web',
      ownerId: OWNER_ID,
      folderId: 'f-b',
      name: 'Print da Web',
      storagePath: `${OWNER_ID}/img-web.jpg`,
      thumbPath: `${OWNER_ID}/img-web_thumb.jpg`,
      localUri: null,
      localThumbUri: null,
      storageUploaded: true,
      width: 1200,
      height: 900,
      sizeBytes: 180000,
      createdAt: '2026-12-26T21:02:00.000Z',
      updatedAt: '2026-12-26T21:02:00.000Z',
      deletedAt: null,
    });

    const result = await runSyncCycle({
      ownerId: OWNER_ID,
      isWifi: true,
      store: h.store,
      transport: h.transport,
    });

    expect(result.healedFolderCyclesCount).toBe(1);
    expect(h.localFolders.get('f-a')?.parentId).toBeNull();
    expect(h.remoteFolders.get('f-a')?.parentId).toBeNull();

    // PULL trouxe `img-web` e Etapa 3 cacheou tanto a miniatura quanto a foto principal (Wi-Fi)!
    expect(h.localImages.get('img-web')?.localThumbUri).toBe(
      'file:///cache/img-web_thumb.jpg',
    );
    expect(h.localImages.get('img-web')?.localUri).toBe(
      'file:///cache/img-web_full.jpg',
    );
  });
});
