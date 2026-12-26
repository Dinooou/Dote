import type {
  OutboxEntry,
  SyncCycleResult,
  SyncFolderRow,
  SyncLocalStore,
  SyncRemoteTransport,
  SyncVisualStatus,
} from '@/features/sync/types';

const PULL_BATCH_LIMIT = 500;
const THUMB_CACHE_BATCH_LIMIT = 24;
const WIFI_FULL_IMAGE_PREFETCH_LIMIT = 4;

/**
 * Calcula o atraso de retentativa exponencial: 2s -> 4s -> 8s -> 16s -> 32s -> máx 60s.
 */
export function computeBackoffDelayMs(attempt: number): number {
  const safeAttempt = Math.max(1, Math.min(10, Math.floor(attempt)));
  return Math.min(60_000, 2_000 * Math.pow(2, safeAttempt - 1));
}

/**
 * Determina qual dos 4 estados visíveis do RF09 deve ser exibido na interface.
 */
export function deriveSyncVisualStatus(params: {
  isOnline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  lastError: string | null;
}): SyncVisualStatus {
  if (!params.isOnline) {
    return 'offline';
  }
  if (params.isSyncing) {
    return 'pending';
  }
  if (params.lastError) {
    return 'error';
  }
  if (params.pendingCount > 0) {
    return 'pending';
  }
  return 'synced';
}

/**
 * Detecta se um erro retornado pelo Postgres corresponde à trigger recursiva `prevent_folder_cycle`
 * (ou violação de ciclo de pastas entre dois dispositivos).
 */
export function isFolderCycleRemoteError(err: unknown): boolean {
  if (!err) {
    return false;
  }
  const msg =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
        ? String((err as { message: unknown }).message)
        : String(err);
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code: unknown }).code)
      : '';

  return (
    /ciclo/i.test(msg) ||
    /folder_cycle/i.test(msg) ||
    /self_parent/i.test(msg) ||
    (code === '23514' && /parent_id|folder/i.test(msg))
  );
}

/**
 * Ordenação topológica em largura (BFS: pais sempre antes de filhos) para lotes de `folders`.
 * Garante que nem o PUSH nem o PULL violem `FOREIGN KEY (parent_id) REFERENCES folders(id)`
 * mesmo quando uma pasta mãe foi renomeada após a criação de suas subpastas!
 */
export function sortFoldersTopologically<
  T extends { id: string; parentId: string | null },
>(folders: readonly T[]): T[] {
  if (folders.length <= 1) {
    return [...folders];
  }

  const byId = new Map<string, T>();
  for (const f of folders) {
    byId.set(f.id, f);
  }

  const childrenByParent = new Map<string, T[]>();
  const roots: T[] = [];

  for (const f of folders) {
    // Se parentId é nulo OU aponta para uma pasta que não faz parte deste lote (já existe fora dele), é raiz do lote
    if (!f.parentId || !byId.has(f.parentId) || f.parentId === f.id) {
      roots.push(f);
    } else {
      const siblings = childrenByParent.get(f.parentId);
      if (siblings) {
        siblings.push(f);
      } else {
        childrenByParent.set(f.parentId, [f]);
      }
    }
  }

  const ordered: T[] = [];
  const visited = new Set<string>();
  const queue: T[] = [...roots];

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (visited.has(current.id)) {
      continue;
    }
    visited.add(current.id);
    ordered.push(current);

    const children = childrenByParent.get(current.id);
    if (children) {
      for (const child of children) {
        if (!visited.has(child.id)) {
          queue.push(child);
        }
      }
    }
  }

  // Fallback defensivo: caso venha algum ciclo anômalo, anexa os remanescentes sem perder dados
  if (ordered.length < folders.length) {
    for (const f of folders) {
      if (!visited.has(f.id)) {
        ordered.push(f);
      }
    }
  }

  return ordered;
}

/**
 * Executa um ciclo completo e idempotente de sincronização (`PUSH` -> `PULL` -> `CACHE`)
 * conforme especificado e aprovado em `docs/sincronizacao.md`.
 */
export async function runSyncCycle(params: {
  ownerId: string;
  isWifi?: boolean;
  store: SyncLocalStore;
  transport: SyncRemoteTransport;
}): Promise<SyncCycleResult> {
  const { ownerId, isWifi = false, store, transport } = params;

  let pushedCount = 0;
  let pulledCount = 0;
  let cachedFilesCount = 0;
  let healedFolderCyclesCount = 0;
  let didApplyRemoteChanges = false;

  // ===========================================================================
  // ETAPA 1 — PUSH (Ordem de FK: folders -> images -> annotations -> DELETE_STORAGE)
  // ===========================================================================
  const outbox = await store.listOutbox(ownerId);

  const folderUpserts = outbox.filter(
    (e) => e.entityType === 'folder' && e.operation === 'UPSERT',
  );
  const imageUpserts = outbox.filter(
    (e) => e.entityType === 'image' && e.operation === 'UPSERT',
  );
  const annotationUpserts = outbox.filter(
    (e) => e.entityType === 'annotation' && e.operation === 'UPSERT',
  );
  const storageDeletes = outbox.filter(
    (e) => e.operation === 'DELETE_STORAGE',
  );

  // 1.1 PUSH Folders em ordem topológica (Pais -> Filhos)
  const folderPairs: {
    entry: OutboxEntry;
    folder: SyncFolderRow;
  }[] = [];

  for (const entry of folderUpserts) {
    const localFolder = await store.getLocalFolder(ownerId, entry.entityId);
    if (!localFolder) {
      await store.removeOutboxSeq(entry.seq);
      continue;
    }
    folderPairs.push({ entry, folder: localFolder });
  }

  const sortedFolders = sortFoldersTopologically(
    folderPairs.map((p) => ({
      id: p.folder.id,
      parentId: p.folder.parentId,
      pair: p,
    })),
  );

  for (const node of sortedFolders) {
    const { entry, folder } = node.pair;
    try {
      let folderToPush = folder;

      // Se a pasta pai foi excluída remotamente enquanto movíamos/criávamos esta pasta ativa offline,
      // ancora na Raiz (`parentId = null`) para nunca deixar subpastas órfãs invisíveis!
      if (folderToPush.parentId && folderToPush.deletedAt === null) {
        const remoteParent = await transport.fetchRemoteFolderById(
          ownerId,
          folderToPush.parentId,
        );
        if (remoteParent && remoteParent.deletedAt !== null) {
          folderToPush = { ...folderToPush, parentId: null };
        }
      }

      try {
        const { updatedAt } = await transport.upsertFolder(folderToPush);
        await store.markFolderSynced(
          ownerId,
          folderToPush.id,
          updatedAt,
          folderToPush.parentId,
          folderToPush.deletedAt,
        );
      } catch (err) {
        // Conflito #5: Ciclo cruzado entre dispositivos -> Auto-cura movendo para a Raiz!
        if (isFolderCycleRemoteError(err)) {
          const healedFolder: SyncFolderRow = {
            ...folderToPush,
            parentId: null,
          };
          const { updatedAt } = await transport.upsertFolder(healedFolder);
          await store.markFolderSynced(
            ownerId,
            healedFolder.id,
            updatedAt,
            null,
            healedFolder.deletedAt,
          );
          healedFolderCyclesCount += 1;
        } else {
          throw err;
        }
      }

      await store.removeOutboxSeq(entry.seq);
      pushedCount += 1;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Falha ao sincronizar pasta.';
      await store.recordOutboxError(entry.seq, message);
      throw err;
    }
  }

  // 1.2 PUSH Images (Upload binário idempotente + resolução Delete-Wins vs Resgate de foto nova)
  for (const entry of imageUpserts) {
    const localImage = await store.getLocalImage(ownerId, entry.entityId);
    if (!localImage) {
      await store.removeOutboxSeq(entry.seq);
      continue;
    }

    try {
      if (localImage.deletedAt === null) {
        if (localImage.storageUploaded) {
          // Imagem já existia no servidor: verifica Conflito #3 (Delete-Wins sobre binário já expurgado)
          const remoteImg = await transport.fetchRemoteImageById(
            ownerId,
            localImage.id,
          );
          const remoteFolder = await transport.fetchRemoteFolderById(
            ownerId,
            localImage.folderId,
          );

          if (remoteImg && remoteImg.deletedAt !== null) {
            await store.applyTerminalImageDeletion(
              ownerId,
              localImage.id,
              remoteImg.deletedAt,
            );
            await store.removeOutboxSeq(entry.seq);
            await store.removeOutboxForEntity({
              ownerId,
              entityType: 'annotation',
              entityId:
                (await store.getLocalAnnotationByImageId(ownerId, localImage.id))
                  ?.id ?? '',
            });
            didApplyRemoteChanges = true;
            continue;
          }

          if (remoteFolder && remoteFolder.deletedAt !== null) {
            await store.applyTerminalImageDeletion(
              ownerId,
              localImage.id,
              remoteFolder.deletedAt,
            );
            await store.removeOutboxSeq(entry.seq);
            didApplyRemoteChanges = true;
            continue;
          }
        } else {
          // Conflito #4: Foto INÉDITA capturada offline! Nunca perder foto nova:
          // se a pasta `P` foi excluída na Web, reativa `P` (movendo-a para a raiz se seu pai estiver excluído)
          const remoteFolder = await transport.fetchRemoteFolderById(
            ownerId,
            localImage.folderId,
          );
          const localParentFolder = await store.getLocalFolder(
            ownerId,
            localImage.folderId,
          );

          if (
            localParentFolder &&
            (!remoteFolder || remoteFolder.deletedAt !== null)
          ) {
            let safeParentId = localParentFolder.parentId;
            if (safeParentId) {
              const grandParent = await transport.fetchRemoteFolderById(
                ownerId,
                safeParentId,
              );
              if (!grandParent || grandParent.deletedAt !== null) {
                safeParentId = null;
              }
            }
            const rescuedFolder: SyncFolderRow = {
              ...localParentFolder,
              parentId: safeParentId,
              deletedAt: null,
            };
            const { updatedAt: folderServerTs } =
              await transport.upsertFolder(rescuedFolder);
            await store.markFolderSynced(
              ownerId,
              rescuedFolder.id,
              folderServerTs,
              safeParentId,
              null,
            );
          }

          // Upload idempotente dos binários (.jpg e _thumb.jpg com upsert: true)
          await transport.uploadImageBinaries(localImage);
          await store.markImageStorageUploaded(ownerId, localImage.id);
        }
      }

      const { updatedAt } = await transport.upsertImage({
        ...localImage,
        storageUploaded: true,
      });
      await store.markImageSynced(ownerId, localImage.id, updatedAt);
      await store.removeOutboxSeq(entry.seq);
      pushedCount += 1;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Falha ao sincronizar imagem.';
      await store.recordOutboxError(entry.seq, message);
      throw err;
    }
  }

  // 1.3 PUSH Annotations (JSONB strokes version: 1 com camadas, traços, textos e post-its)
  for (const entry of annotationUpserts) {
    const localAnn = await store.getLocalAnnotation(ownerId, entry.entityId);
    if (!localAnn) {
      await store.removeOutboxSeq(entry.seq);
      continue;
    }

    try {
      if (localAnn.deletedAt === null) {
        // Verifica Conflito #3: se a imagem base foi excluída localmente ou remotamente, Delete-Wins!
        const localParentImg = await store.getLocalImage(
          ownerId,
          localAnn.imageId,
        );
        if (!localParentImg || localParentImg.deletedAt !== null) {
          await store.applyTerminalAnnotationDeletionByImage(
            ownerId,
            localAnn.imageId,
            localParentImg?.deletedAt ?? new Date().toISOString(),
          );
          await store.removeOutboxSeq(entry.seq);
          continue;
        }

        const remoteImg = await transport.fetchRemoteImageById(
          ownerId,
          localAnn.imageId,
        );
        if (!remoteImg || remoteImg.deletedAt !== null) {
          const termTs = remoteImg?.deletedAt ?? new Date().toISOString();
          await store.applyTerminalImageDeletion(
            ownerId,
            localAnn.imageId,
            termTs,
          );
          await store.removeOutboxSeq(entry.seq);
          didApplyRemoteChanges = true;
          continue;
        }
      }

      const { updatedAt } = await transport.upsertAnnotation(localAnn);
      await store.markAnnotationSynced(ownerId, localAnn.id, updatedAt);
      await store.removeOutboxSeq(entry.seq);
      pushedCount += 1;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Falha ao sincronizar desenho.';
      await store.recordOutboxError(entry.seq, message);
      throw err;
    }
  }

  // 1.4 PUSH Limpeza de Storage (pós-expiração do botão "Desfazer")
  for (const entry of storageDeletes) {
    const localImg = await store.getLocalImage(ownerId, entry.entityId);
    // Se o usuário restaurou a imagem (deletedAt === null), descarta o DELETE_STORAGE com segurança!
    if (!localImg || localImg.deletedAt === null) {
      await store.removeOutboxSeq(entry.seq);
      continue;
    }

    try {
      await transport.deleteStorageObjects([
        localImg.storagePath,
        localImg.thumbPath,
      ]);
      await store.removeOutboxSeq(entry.seq);
      pushedCount += 1;
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Falha ao limpar arquivos excluídos.';
      await store.recordOutboxError(entry.seq, message);
      throw err;
    }
  }

  // ===========================================================================
  // ETAPA 2 — PULL INCREMENTAL (Por cursor updated_at oficial do servidor)
  // ===========================================================================
  // Escudo de Entidade Suja (Conflito #6): relê a outbox caso o usuário tenha
  // acabado de desenhar enquanto o PUSH rodava
  const remainingOutbox = await store.listOutbox(ownerId);
  const dirtyFolderIds = new Set(
    remainingOutbox
      .filter((e) => e.entityType === 'folder' && e.operation === 'UPSERT')
      .map((e) => e.entityId),
  );
  const dirtyImageIds = new Set(
    remainingOutbox
      .filter((e) => e.entityType === 'image' && e.operation === 'UPSERT')
      .map((e) => e.entityId),
  );
  const dirtyAnnotationIds = new Set(
    remainingOutbox
      .filter((e) => e.entityType === 'annotation' && e.operation === 'UPSERT')
      .map((e) => e.entityId),
  );

  // 2.1 PULL Folders (paginado + ordenado topologicamente Pais -> Filhos)
  let folderCursor = await store.getMeta(ownerId, 'last_pulled_folders_at');
  for (let page = 0; page < 20; page += 1) {
    const batch = await transport.pullFoldersSince(
      ownerId,
      folderCursor,
      PULL_BATCH_LIMIT,
    );
    if (batch.length === 0) {
      break;
    }

    const orderedBatch = sortFoldersTopologically(batch);
    let maxUpdatedAt = folderCursor;

    for (const remoteFolder of orderedBatch) {
      if (!maxUpdatedAt || remoteFolder.updatedAt > maxUpdatedAt) {
        maxUpdatedAt = remoteFolder.updatedAt;
      }
      if (dirtyFolderIds.has(remoteFolder.id)) {
        continue;
      }
      const existing = await store.getLocalFolder(ownerId, remoteFolder.id);
      if (
        !existing ||
        existing.updatedAt !== remoteFolder.updatedAt ||
        existing.deletedAt !== remoteFolder.deletedAt ||
        existing.name !== remoteFolder.name ||
        existing.parentId !== remoteFolder.parentId
      ) {
        await store.applyPulledFolder(remoteFolder);
        pulledCount += 1;
        didApplyRemoteChanges = true;
      }
    }

    if (maxUpdatedAt && maxUpdatedAt !== folderCursor) {
      await store.setMeta(ownerId, 'last_pulled_folders_at', maxUpdatedAt);
      folderCursor = maxUpdatedAt;
    }
    if (batch.length < PULL_BATCH_LIMIT) {
      break;
    }
  }

  // 2.2 PULL Images
  let imageCursor = await store.getMeta(ownerId, 'last_pulled_images_at');
  for (let page = 0; page < 20; page += 1) {
    const batch = await transport.pullImagesSince(
      ownerId,
      imageCursor,
      PULL_BATCH_LIMIT,
    );
    if (batch.length === 0) {
      break;
    }

    let maxUpdatedAt = imageCursor;
    for (const remoteImg of batch) {
      if (!maxUpdatedAt || remoteImg.updatedAt > maxUpdatedAt) {
        maxUpdatedAt = remoteImg.updatedAt;
      }
      // Exclusão remota de imagem (Delete-Wins) prevalece sobre edições de metadados obsoletas
      if (
        dirtyImageIds.has(remoteImg.id) &&
        remoteImg.deletedAt === null
      ) {
        continue;
      }
      const existing = await store.getLocalImage(ownerId, remoteImg.id);
      if (
        !existing ||
        existing.updatedAt !== remoteImg.updatedAt ||
        existing.deletedAt !== remoteImg.deletedAt ||
        existing.name !== remoteImg.name ||
        existing.folderId !== remoteImg.folderId
      ) {
        await store.applyPulledImage(remoteImg);
        pulledCount += 1;
        didApplyRemoteChanges = true;
      }
    }

    if (maxUpdatedAt && maxUpdatedAt !== imageCursor) {
      await store.setMeta(ownerId, 'last_pulled_images_at', maxUpdatedAt);
      imageCursor = maxUpdatedAt;
    }
    if (batch.length < PULL_BATCH_LIMIT) {
      break;
    }
  }

  // 2.3 PULL Annotations
  let annotationCursor = await store.getMeta(
    ownerId,
    'last_pulled_annotations_at',
  );
  for (let page = 0; page < 20; page += 1) {
    const batch = await transport.pullAnnotationsSince(
      ownerId,
      annotationCursor,
      PULL_BATCH_LIMIT,
    );
    if (batch.length === 0) {
      break;
    }

    let maxUpdatedAt = annotationCursor;
    for (const remoteAnn of batch) {
      if (!maxUpdatedAt || remoteAnn.updatedAt > maxUpdatedAt) {
        maxUpdatedAt = remoteAnn.updatedAt;
      }
      const existingByImage = await store.getLocalAnnotationByImageId(
        ownerId,
        remoteAnn.imageId,
      );
      if (
        dirtyAnnotationIds.has(remoteAnn.id) ||
        (existingByImage && dirtyAnnotationIds.has(existingByImage.id))
      ) {
        continue;
      }
      if (
        !existingByImage ||
        existingByImage.updatedAt !== remoteAnn.updatedAt ||
        existingByImage.deletedAt !== remoteAnn.deletedAt
      ) {
        await store.applyPulledAnnotation(remoteAnn);
        pulledCount += 1;
        didApplyRemoteChanges = true;
      }
    }

    if (maxUpdatedAt && maxUpdatedAt !== annotationCursor) {
      await store.setMeta(ownerId, 'last_pulled_annotations_at', maxUpdatedAt);
      annotationCursor = maxUpdatedAt;
    }
    if (batch.length < PULL_BATCH_LIMIT) {
      break;
    }
  }

  // ===========================================================================
  // ETAPA 3 — CACHE LOCAL DE ARQUIVOS (Miniaturas + Pré-busca leve em Wi-Fi)
  // ===========================================================================
  const missingThumbs = await store.listImagesMissingThumbCache(
    ownerId,
    THUMB_CACHE_BATCH_LIMIT,
  );
  for (const img of missingThumbs) {
    try {
      const localThumb = await transport.downloadStorageObjectToCache({
        ownerId,
        imageId: img.id,
        storagePath: img.thumbPath,
        kind: 'thumb',
      });
      if (localThumb) {
        await store.saveCachedImageUri({
          ownerId,
          imageId: img.id,
          kind: 'thumb',
          localFileUri: localThumb,
        });
        cachedFilesCount += 1;
        didApplyRemoteChanges = true;
      }
    } catch {
      // Falha isolada de cache de uma miniatura não aborta o ciclo já sincronizado
    }
  }

  if (isWifi) {
    const missingFull = await store.listImagesMissingFullCache(
      ownerId,
      WIFI_FULL_IMAGE_PREFETCH_LIMIT,
    );
    for (const img of missingFull) {
      try {
        const localFull = await transport.downloadStorageObjectToCache({
          ownerId,
          imageId: img.id,
          storagePath: img.storagePath,
          kind: 'full',
        });
        if (localFull) {
          await store.saveCachedImageUri({
            ownerId,
            imageId: img.id,
            kind: 'full',
            localFileUri: localFull,
          });
          cachedFilesCount += 1;
        }
      } catch {
        // Falha de pré-busca em segundo plano é silenciosa
      }
    }
  }

  await store.setMeta(ownerId, 'last_synced_at', new Date().toISOString());

  return {
    pushedCount,
    pulledCount,
    cachedFilesCount,
    healedFolderCyclesCount,
    didApplyRemoteChanges,
  };
}
