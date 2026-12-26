import * as FileSystem from 'expo-file-system/legacy';
import {
  enqueueLocalSyncMutation,
  getLocalDatabase,
} from '@/core/db/sqlite.native';
import { getSupabaseClient } from '@/core/supabase/client';
import {
  buildImageStoragePaths,
  IMAGES_BUCKET_ID,
} from '@/core/supabase/storage-paths';
import type { FolderRecord } from '@/features/folders/types';
import {
  buildImageMoveFolderOptions,
  computeEffectiveImageUpdatedAt,
  validateImageName,
} from '@/features/images/image-domain';
import type {
  DeletedImageSnapshot,
  ImageFolderTargetOption,
  ImageListItem,
  ImagesRepository,
  ProcessedImageResult,
} from '@/features/images/types';
import { generateUuid } from '@/shared/utils/uuid';

interface SqliteImageWithAnnRow {
  id: string;
  owner_id: string;
  folder_id: string;
  name: string;
  storage_path: string;
  thumb_path: string;
  local_uri: string | null;
  local_thumb_uri: string | null;
  width: number;
  height: number;
  size_bytes: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  ann_updated_at: string | null;
  ann_deleted_at: string | null;
}

interface SqliteFolderSimpleRow {
  id: string;
  owner_id: string;
  parent_id: string | null;
  name: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export function getOwnerImagesDirUri(ownerId: string): string {
  const baseDir = FileSystem.documentDirectory;
  if (!baseDir) {
    throw new Error('Diretório local de documentos indisponível no aparelho.');
  }
  return `${baseDir}dote-images/${ownerId}/`;
}

function extractExtensionFromPath(storagePath: string): string {
  const dotIdx = storagePath.lastIndexOf('.');
  if (dotIdx < 0 || dotIdx === storagePath.length - 1) {
    return 'jpg';
  }
  return storagePath.slice(dotIdx + 1).toLowerCase();
}

function mapRowToImageListItem(row: SqliteImageWithAnnRow): ImageListItem {
  const effectiveUpdatedAt = computeEffectiveImageUpdatedAt({
    imageUpdatedAt: row.updated_at,
    annotationUpdatedAt: row.ann_updated_at,
    annotationDeletedAt: row.ann_deleted_at,
  });

  return {
    id: row.id,
    ownerId: row.owner_id,
    folderId: row.folder_id,
    name: row.name,
    storagePath: row.storage_path,
    thumbPath: row.thumb_path,
    width: row.width,
    height: row.height,
    sizeBytes: row.size_bytes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
    effectiveUpdatedAt,
    thumbnailUrl: row.local_thumb_uri ?? row.local_uri,
    fullImageUrl: row.local_uri,
  };
}

export class SqliteImagesRepository implements ImagesRepository {
  async listByFolder(params: {
    ownerId: string;
    folderId: string;
  }): Promise<ImageListItem[]> {
    const db = await getLocalDatabase();

    const rows = await db.getAllAsync<SqliteImageWithAnnRow>(
      `SELECT
         i.id,
         i.owner_id,
         i.folder_id,
         i.name,
         i.storage_path,
         i.thumb_path,
         i.local_uri,
         i.local_thumb_uri,
         i.width,
         i.height,
         i.size_bytes,
         i.created_at,
         i.updated_at,
         i.deleted_at,
         a.updated_at AS ann_updated_at,
         a.deleted_at AS ann_deleted_at
       FROM images AS i
       LEFT JOIN annotations AS a
         ON a.image_id = i.id AND a.deleted_at IS NULL
       WHERE i.owner_id = ?
         AND i.folder_id = ?
         AND i.deleted_at IS NULL
       ORDER BY i.created_at DESC`,
      [params.ownerId, params.folderId],
    );

    return rows.map(mapRowToImageListItem);
  }

  async getImageById(params: {
    ownerId: string;
    imageId: string;
  }): Promise<ImageListItem | null> {
    const db = await getLocalDatabase();

    const row = await db.getFirstAsync<SqliteImageWithAnnRow>(
      `SELECT
         i.id,
         i.owner_id,
         i.folder_id,
         i.name,
         i.storage_path,
         i.thumb_path,
         i.local_uri,
         i.local_thumb_uri,
         i.width,
         i.height,
         i.size_bytes,
         i.created_at,
         i.updated_at,
         i.deleted_at,
         a.updated_at AS ann_updated_at,
         a.deleted_at AS ann_deleted_at
       FROM images AS i
       LEFT JOIN annotations AS a
         ON a.image_id = i.id AND a.deleted_at IS NULL
       WHERE i.id = ?
         AND i.owner_id = ?
         AND i.deleted_at IS NULL`,
      [params.imageId, params.ownerId],
    );

    if (!row) {
      return null;
    }

    // Se a imagem veio da Web via PULL e ainda não tem o arquivo de alta resolução (~2000 px)
    // no cache local do celular, tenta baixá-lo sob demanda e gravá-lo definitivamente em disco.
    if (!row.local_uri) {
      try {
        const supabase = getSupabaseClient();
        const { data: signedData } = await supabase.storage
          .from(IMAGES_BUCKET_ID)
          .createSignedUrl(row.storage_path, 120);

        if (signedData?.signedUrl) {
          const ownerDir = getOwnerImagesDirUri(params.ownerId);
          await FileSystem.makeDirectoryAsync(ownerDir, {
            intermediates: true,
          });
          const ext = extractExtensionFromPath(row.storage_path);
          const targetLocalUri = `${ownerDir}${row.id}.${ext}`;
          const dl = await FileSystem.downloadAsync(
            signedData.signedUrl,
            targetLocalUri,
          );
          if (dl.status >= 200 && dl.status < 300) {
            await db.runAsync(
              `UPDATE images
                  SET local_uri = ?, storage_uploaded = 1
                WHERE id = ? AND owner_id = ?`,
              [targetLocalUri, row.id, params.ownerId],
            );
            row.local_uri = targetLocalUri;
          }
        }
      } catch {
        // Se estiver offline antes do primeiro download em alta resolução,
        // `mapRowToImageListItem` continua funcionando usando `local_thumb_uri` em cache!
      }
    }

    return mapRowToImageListItem(row);
  }

  async listTargetFoldersForMove(params: {
    ownerId: string;
    currentFolderId: string;
  }): Promise<ImageFolderTargetOption[]> {
    const db = await getLocalDatabase();
    const rows = await db.getAllAsync<SqliteFolderSimpleRow>(
      `SELECT id, owner_id, parent_id, name, created_at, updated_at, deleted_at
         FROM folders
        WHERE owner_id = ? AND deleted_at IS NULL`,
      [params.ownerId],
    );

    const folders: FolderRecord[] = rows.map((r) => ({
      id: r.id,
      ownerId: r.owner_id,
      parentId: r.parent_id,
      name: r.name,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      deletedAt: r.deleted_at,
    }));

    return buildImageMoveFolderOptions(folders, params.currentFolderId);
  }

  async importImage(params: {
    ownerId: string;
    folderId: string;
    name: string;
    processed: ProcessedImageResult;
  }): Promise<ImageListItem> {
    const validation = validateImageName(params.name);
    if (!validation.isValid) {
      throw new Error(validation.errorMessage ?? 'Nome de imagem inválido.');
    }

    const db = await getLocalDatabase();
    const folderRow = await db.getFirstAsync<{ id: string }>(
      `SELECT id FROM folders WHERE id = ? AND owner_id = ? AND deleted_at IS NULL`,
      [params.folderId, params.ownerId],
    );

    if (!folderRow) {
      throw new Error('A pasta de destino não existe ou foi excluída.');
    }

    const imageId = generateUuid();
    const { storagePath, thumbPath } = buildImageStoragePaths({
      ownerId: params.ownerId,
      imageId,
      extension: params.processed.extension,
    });

    const ownerDir = getOwnerImagesDirUri(params.ownerId);
    await FileSystem.makeDirectoryAsync(ownerDir, { intermediates: true });

    const localUri = `${ownerDir}${imageId}.${params.processed.extension}`;
    const localThumbUri = `${ownerDir}${imageId}_thumb.${params.processed.extension}`;

    await FileSystem.copyAsync({
      from: params.processed.mainUri,
      to: localUri,
    });
    await FileSystem.copyAsync({
      from: params.processed.thumbUri,
      to: localThumbUri,
    });

    const fileInfo = await FileSystem.getInfoAsync(localUri);
    const sizeBytes =
      fileInfo.exists && 'size' in fileInfo && typeof fileInfo.size === 'number'
        ? fileInfo.size
        : 0;

    const nowIso = new Date().toISOString();

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `INSERT INTO images (
           id,
           owner_id,
           folder_id,
           name,
           storage_path,
           thumb_path,
           local_uri,
           local_thumb_uri,
           width,
           height,
           size_bytes,
           created_at,
           updated_at,
           deleted_at,
           sync_status
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'pending')`,
        [
          imageId,
          params.ownerId,
          params.folderId,
          validation.normalizedName,
          storagePath,
          thumbPath,
          localUri,
          localThumbUri,
          params.processed.width,
          params.processed.height,
          sizeBytes,
          nowIso,
          nowIso,
        ],
      );

      await enqueueLocalSyncMutation(db, {
        ownerId: params.ownerId,
        entityType: 'image',
        entityId: imageId,
        operation: 'UPSERT',
        timestampIso: nowIso,
      });
    });

    return {
      id: imageId,
      ownerId: params.ownerId,
      folderId: params.folderId,
      name: validation.normalizedName,
      storagePath,
      thumbPath,
      width: params.processed.width,
      height: params.processed.height,
      sizeBytes,
      createdAt: nowIso,
      updatedAt: nowIso,
      deletedAt: null,
      effectiveUpdatedAt: nowIso,
      thumbnailUrl: localThumbUri,
      fullImageUrl: localUri,
    };
  }

  async renameImage(params: {
    ownerId: string;
    imageId: string;
    newName: string;
  }): Promise<void> {
    const validation = validateImageName(params.newName);
    if (!validation.isValid) {
      throw new Error(validation.errorMessage ?? 'Nome de imagem inválido.');
    }

    const db = await getLocalDatabase();
    const nowIso = new Date().toISOString();

    await db.withTransactionAsync(async () => {
      const result = await db.runAsync(
        `UPDATE images
            SET name = ?, updated_at = ?, sync_status = 'pending'
          WHERE id = ? AND owner_id = ? AND deleted_at IS NULL`,
        [validation.normalizedName, nowIso, params.imageId, params.ownerId],
      );

      if (result.changes === 0) {
        throw new Error('Imagem não encontrada para renomear.');
      }

      await enqueueLocalSyncMutation(db, {
        ownerId: params.ownerId,
        entityType: 'image',
        entityId: params.imageId,
        operation: 'UPSERT',
        timestampIso: nowIso,
      });
    });
  }

  async moveImage(params: {
    ownerId: string;
    imageId: string;
    targetFolderId: string;
  }): Promise<void> {
    const db = await getLocalDatabase();
    const targetFolder = await db.getFirstAsync<{ id: string }>(
      `SELECT id FROM folders WHERE id = ? AND owner_id = ? AND deleted_at IS NULL`,
      [params.targetFolderId, params.ownerId],
    );

    if (!targetFolder) {
      throw new Error('A pasta de destino não existe ou foi excluída.');
    }

    const nowIso = new Date().toISOString();

    await db.withTransactionAsync(async () => {
      const result = await db.runAsync(
        `UPDATE images
            SET folder_id = ?, updated_at = ?, sync_status = 'pending'
          WHERE id = ? AND owner_id = ? AND deleted_at IS NULL`,
        [params.targetFolderId, nowIso, params.imageId, params.ownerId],
      );

      if (result.changes === 0) {
        throw new Error('Imagem não encontrada para mover.');
      }

      await enqueueLocalSyncMutation(db, {
        ownerId: params.ownerId,
        entityType: 'image',
        entityId: params.imageId,
        operation: 'UPSERT',
        timestampIso: nowIso,
      });
    });
  }

  async softDeleteImage(params: {
    ownerId: string;
    imageId: string;
  }): Promise<DeletedImageSnapshot> {
    const db = await getLocalDatabase();
    const imgRow = await db.getFirstAsync<{
      id: string;
      name: string;
      storage_path: string;
      thumb_path: string;
      local_uri: string | null;
      local_thumb_uri: string | null;
    }>(
      `SELECT id, name, storage_path, thumb_path, local_uri, local_thumb_uri
         FROM images
        WHERE id = ? AND owner_id = ? AND deleted_at IS NULL`,
      [params.imageId, params.ownerId],
    );

    if (!imgRow) {
      throw new Error('A imagem selecionada não existe ou já foi excluída.');
    }

    const annRow = await db.getFirstAsync<{ id: string }>(
      `SELECT id FROM annotations
        WHERE image_id = ? AND owner_id = ? AND deleted_at IS NULL`,
      [params.imageId, params.ownerId],
    );

    const deletedAt = new Date().toISOString();

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `UPDATE images
            SET deleted_at = ?, updated_at = ?, sync_status = 'pending'
          WHERE id = ? AND owner_id = ?`,
        [deletedAt, deletedAt, params.imageId, params.ownerId],
      );
      await enqueueLocalSyncMutation(db, {
        ownerId: params.ownerId,
        entityType: 'image',
        entityId: params.imageId,
        operation: 'UPSERT',
        timestampIso: deletedAt,
      });

      if (annRow) {
        await db.runAsync(
          `UPDATE annotations
              SET deleted_at = ?, updated_at = ?, sync_status = 'pending'
            WHERE id = ? AND owner_id = ?`,
          [deletedAt, deletedAt, annRow.id, params.ownerId],
        );
        await enqueueLocalSyncMutation(db, {
          ownerId: params.ownerId,
          entityType: 'annotation',
          entityId: annRow.id,
          operation: 'UPSERT',
          timestampIso: deletedAt,
        });
      }
    });

    return {
      imageId: imgRow.id,
      imageName: imgRow.name,
      deletedAt,
      storagePath: imgRow.storage_path,
      thumbPath: imgRow.thumb_path,
      localUri: imgRow.local_uri,
      localThumbUri: imgRow.local_thumb_uri,
      annotationId: annRow?.id ?? null,
    };
  }

  async restoreImage(params: {
    ownerId: string;
    snapshot: DeletedImageSnapshot;
  }): Promise<void> {
    const db = await getLocalDatabase();
    const nowIso = new Date().toISOString();
    const { imageId, annotationId, deletedAt } = params.snapshot;

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `UPDATE images
            SET deleted_at = NULL, updated_at = ?, sync_status = 'pending'
          WHERE id = ? AND owner_id = ? AND deleted_at = ?`,
        [nowIso, imageId, params.ownerId, deletedAt],
      );
      await enqueueLocalSyncMutation(db, {
        ownerId: params.ownerId,
        entityType: 'image',
        entityId: imageId,
        operation: 'UPSERT',
        timestampIso: nowIso,
      });

      if (annotationId) {
        await db.runAsync(
          `UPDATE annotations
              SET deleted_at = NULL, updated_at = ?, sync_status = 'pending'
            WHERE id = ? AND owner_id = ? AND deleted_at = ?`,
          [nowIso, annotationId, params.ownerId, deletedAt],
        );
        await enqueueLocalSyncMutation(db, {
          ownerId: params.ownerId,
          entityType: 'annotation',
          entityId: annotationId,
          operation: 'UPSERT',
          timestampIso: nowIso,
        });
      }
    });
  }

  async purgeDeletedImageBinaries(params: {
    ownerId: string;
    snapshot: DeletedImageSnapshot;
  }): Promise<void> {
    const db = await getLocalDatabase();

    // Confirma que o usuário não tocou em "Desfazer" antes de remover os binários
    const row = await db.getFirstAsync<{ deleted_at: string | null }>(
      `SELECT deleted_at FROM images WHERE id = ? AND owner_id = ?`,
      [params.snapshot.imageId, params.ownerId],
    );

    if (!row || row.deleted_at === null) {
      return;
    }

    if (params.snapshot.localUri) {
      await FileSystem.deleteAsync(params.snapshot.localUri, {
        idempotent: true,
      });
    }
    if (params.snapshot.localThumbUri) {
      await FileSystem.deleteAsync(params.snapshot.localThumbUri, {
        idempotent: true,
      });
    }

    const nowIso = new Date().toISOString();
    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `UPDATE images
            SET local_uri = NULL, local_thumb_uri = NULL
          WHERE id = ? AND owner_id = ? AND deleted_at IS NOT NULL`,
        [params.snapshot.imageId, params.ownerId],
      );

      await enqueueLocalSyncMutation(db, {
        ownerId: params.ownerId,
        entityType: 'image',
        entityId: params.snapshot.imageId,
        operation: 'DELETE_STORAGE',
        timestampIso: nowIso,
      });
    });
  }
}
