import * as FileSystem from 'expo-file-system/legacy';
import { getLocalDatabase } from '@/core/db/sqlite.native';
import {
  type AnnotationsStrokesPayloadV1,
  createEmptyStrokesPayload,
  isValidStrokesPayloadV1,
} from '@/core/supabase/database.types';
import type {
  OutboxEntry,
  SyncAnnotationRow,
  SyncEntityType,
  SyncFolderRow,
  SyncImageRow,
  SyncLocalStore,
  SyncMetaKey,
  SyncOutboxOperation,
} from '@/features/sync/types';

function parseStrokesJson(raw: string): AnnotationsStrokesPayloadV1 {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (isValidStrokesPayloadV1(parsed)) {
      return parsed;
    }
  } catch {
    // Fallback defensivo
  }
  return createEmptyStrokesPayload();
}

export class SqliteSyncStore implements SyncLocalStore {
  async listOutbox(ownerId: string): Promise<OutboxEntry[]> {
    const db = await getLocalDatabase();
    const rows = await db.getAllAsync<{
      seq: number;
      owner_id: string;
      entity_type: SyncEntityType;
      entity_id: string;
      operation: SyncOutboxOperation;
      attempts: number;
      last_error: string | null;
      created_at: string;
    }>(
      `SELECT seq, owner_id, entity_type, entity_id, operation, attempts, last_error, created_at
         FROM sync_outbox
        WHERE owner_id = ?
        ORDER BY seq ASC`,
      [ownerId],
    );

    return rows.map((r) => ({
      seq: r.seq,
      ownerId: r.owner_id,
      entityType: r.entity_type,
      entityId: r.entity_id,
      operation: r.operation,
      attempts: r.attempts,
      lastError: r.last_error,
      createdAt: r.created_at,
    }));
  }

  async countOutbox(ownerId: string): Promise<number> {
    const db = await getLocalDatabase();
    const row = await db.getFirstAsync<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM sync_outbox WHERE owner_id = ?`,
      [ownerId],
    );
    return row?.cnt ?? 0;
  }

  async removeOutboxSeq(seq: number): Promise<void> {
    const db = await getLocalDatabase();
    await db.runAsync(`DELETE FROM sync_outbox WHERE seq = ?`, [seq]);
  }

  async removeOutboxForEntity(params: {
    ownerId: string;
    entityType: SyncEntityType;
    entityId: string;
    operation?: SyncOutboxOperation;
  }): Promise<void> {
    if (!params.entityId) {
      return;
    }
    const db = await getLocalDatabase();
    if (params.operation) {
      await db.runAsync(
        `DELETE FROM sync_outbox
          WHERE owner_id = ? AND entity_type = ? AND entity_id = ? AND operation = ?`,
        [params.ownerId, params.entityType, params.entityId, params.operation],
      );
    } else {
      await db.runAsync(
        `DELETE FROM sync_outbox
          WHERE owner_id = ? AND entity_type = ? AND entity_id = ?`,
        [params.ownerId, params.entityType, params.entityId],
      );
    }
  }

  async recordOutboxError(seq: number, errorMessage: string): Promise<void> {
    const db = await getLocalDatabase();
    await db.runAsync(
      `UPDATE sync_outbox
          SET attempts = attempts + 1,
              last_error = ?
        WHERE seq = ?`,
      [errorMessage.slice(0, 500), seq],
    );
  }

  async getMeta(ownerId: string, key: SyncMetaKey): Promise<string | null> {
    const db = await getLocalDatabase();
    const row = await db.getFirstAsync<{ meta_value: string }>(
      `SELECT meta_value FROM sync_meta WHERE owner_id = ? AND meta_key = ?`,
      [ownerId, key],
    );
    return row?.meta_value ?? null;
  }

  async setMeta(
    ownerId: string,
    key: SyncMetaKey,
    value: string,
  ): Promise<void> {
    const db = await getLocalDatabase();
    await db.runAsync(
      `INSERT INTO sync_meta (owner_id, meta_key, meta_value)
       VALUES (?, ?, ?)
       ON CONFLICT(owner_id, meta_key) DO UPDATE SET meta_value = excluded.meta_value`,
      [ownerId, key, value],
    );
  }

  async getLocalFolder(
    ownerId: string,
    folderId: string,
  ): Promise<SyncFolderRow | null> {
    const db = await getLocalDatabase();
    const row = await db.getFirstAsync<{
      id: string;
      owner_id: string;
      parent_id: string | null;
      name: string;
      created_at: string;
      updated_at: string;
      deleted_at: string | null;
    }>(
      `SELECT id, owner_id, parent_id, name, created_at, updated_at, deleted_at
         FROM folders
        WHERE id = ? AND owner_id = ?`,
      [folderId, ownerId],
    );
    if (!row) {
      return null;
    }
    return {
      id: row.id,
      ownerId: row.owner_id,
      parentId: row.parent_id,
      name: row.name,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      deletedAt: row.deleted_at,
    };
  }

  async getLocalImage(
    ownerId: string,
    imageId: string,
  ): Promise<SyncImageRow | null> {
    const db = await getLocalDatabase();
    const row = await db.getFirstAsync<{
      id: string;
      owner_id: string;
      folder_id: string;
      name: string;
      storage_path: string;
      thumb_path: string;
      local_uri: string | null;
      local_thumb_uri: string | null;
      storage_uploaded: number;
      width: number;
      height: number;
      size_bytes: number;
      created_at: string;
      updated_at: string;
      deleted_at: string | null;
    }>(
      `SELECT id, owner_id, folder_id, name, storage_path, thumb_path,
              local_uri, local_thumb_uri, storage_uploaded, width, height, size_bytes,
              created_at, updated_at, deleted_at
         FROM images
        WHERE id = ? AND owner_id = ?`,
      [imageId, ownerId],
    );
    if (!row) {
      return null;
    }
    return {
      id: row.id,
      ownerId: row.owner_id,
      folderId: row.folder_id,
      name: row.name,
      storagePath: row.storage_path,
      thumbPath: row.thumb_path,
      localUri: row.local_uri,
      localThumbUri: row.local_thumb_uri,
      storageUploaded: row.storage_uploaded === 1,
      width: row.width,
      height: row.height,
      sizeBytes: row.size_bytes,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      deletedAt: row.deleted_at,
    };
  }

  async getLocalAnnotation(
    ownerId: string,
    annotationId: string,
  ): Promise<SyncAnnotationRow | null> {
    const db = await getLocalDatabase();
    const row = await db.getFirstAsync<{
      id: string;
      owner_id: string;
      image_id: string;
      strokes: string;
      created_at: string;
      updated_at: string;
      deleted_at: string | null;
    }>(
      `SELECT id, owner_id, image_id, strokes, created_at, updated_at, deleted_at
         FROM annotations
        WHERE id = ? AND owner_id = ?`,
      [annotationId, ownerId],
    );
    if (!row) {
      return null;
    }
    return {
      id: row.id,
      ownerId: row.owner_id,
      imageId: row.image_id,
      strokes: parseStrokesJson(row.strokes),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      deletedAt: row.deleted_at,
    };
  }

  async getLocalAnnotationByImageId(
    ownerId: string,
    imageId: string,
  ): Promise<SyncAnnotationRow | null> {
    const db = await getLocalDatabase();
    const row = await db.getFirstAsync<{
      id: string;
      owner_id: string;
      image_id: string;
      strokes: string;
      created_at: string;
      updated_at: string;
      deleted_at: string | null;
    }>(
      `SELECT id, owner_id, image_id, strokes, created_at, updated_at, deleted_at
         FROM annotations
        WHERE image_id = ? AND owner_id = ?`,
      [imageId, ownerId],
    );
    if (!row) {
      return null;
    }
    return {
      id: row.id,
      ownerId: row.owner_id,
      imageId: row.image_id,
      strokes: parseStrokesJson(row.strokes),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      deletedAt: row.deleted_at,
    };
  }

  async markFolderSynced(
    ownerId: string,
    folderId: string,
    serverUpdatedAt: string,
    overrideParentId?: string | null,
    overrideDeletedAt?: string | null,
  ): Promise<void> {
    const db = await getLocalDatabase();
    if (overrideParentId !== undefined || overrideDeletedAt !== undefined) {
      const current = await this.getLocalFolder(ownerId, folderId);
      const nextParent =
        overrideParentId !== undefined
          ? overrideParentId
          : (current?.parentId ?? null);
      const nextDeleted =
        overrideDeletedAt !== undefined
          ? overrideDeletedAt
          : (current?.deletedAt ?? null);

      await db.runAsync(
        `UPDATE folders
            SET updated_at = ?,
                parent_id = ?,
                deleted_at = ?,
                sync_status = 'synced'
          WHERE id = ? AND owner_id = ?`,
        [serverUpdatedAt, nextParent, nextDeleted, folderId, ownerId],
      );
    } else {
      await db.runAsync(
        `UPDATE folders
            SET updated_at = ?, sync_status = 'synced'
          WHERE id = ? AND owner_id = ?`,
        [serverUpdatedAt, folderId, ownerId],
      );
    }
  }

  async markImageStorageUploaded(
    ownerId: string,
    imageId: string,
  ): Promise<void> {
    const db = await getLocalDatabase();
    await db.runAsync(
      `UPDATE images SET storage_uploaded = 1 WHERE id = ? AND owner_id = ?`,
      [imageId, ownerId],
    );
  }

  async markImageSynced(
    ownerId: string,
    imageId: string,
    serverUpdatedAt: string,
  ): Promise<void> {
    const db = await getLocalDatabase();
    await db.runAsync(
      `UPDATE images
          SET updated_at = ?, storage_uploaded = 1, sync_status = 'synced'
        WHERE id = ? AND owner_id = ?`,
      [serverUpdatedAt, imageId, ownerId],
    );
  }

  async applyTerminalImageDeletion(
    ownerId: string,
    imageId: string,
    deletedAt: string,
  ): Promise<void> {
    const db = await getLocalDatabase();
    const existing = await this.getLocalImage(ownerId, imageId);
    if (existing?.localUri) {
      await FileSystem.deleteAsync(existing.localUri, {
        idempotent: true,
      }).catch(() => undefined);
    }
    if (existing?.localThumbUri) {
      await FileSystem.deleteAsync(existing.localThumbUri, {
        idempotent: true,
      }).catch(() => undefined);
    }

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `UPDATE images
            SET deleted_at = ?,
                updated_at = ?,
                local_uri = NULL,
                local_thumb_uri = NULL,
                sync_status = 'synced'
          WHERE id = ? AND owner_id = ?`,
        [deletedAt, deletedAt, imageId, ownerId],
      );
      await db.runAsync(
        `UPDATE annotations
            SET deleted_at = ?,
                updated_at = ?,
                sync_status = 'synced'
          WHERE image_id = ? AND owner_id = ?`,
        [deletedAt, deletedAt, imageId, ownerId],
      );
    });
  }

  async markAnnotationSynced(
    ownerId: string,
    annotationId: string,
    serverUpdatedAt: string,
  ): Promise<void> {
    const db = await getLocalDatabase();
    await db.runAsync(
      `UPDATE annotations
          SET updated_at = ?, sync_status = 'synced'
        WHERE id = ? AND owner_id = ?`,
      [serverUpdatedAt, annotationId, ownerId],
    );
  }

  async applyTerminalAnnotationDeletionByImage(
    ownerId: string,
    imageId: string,
    deletedAt: string,
  ): Promise<void> {
    const db = await getLocalDatabase();
    await db.runAsync(
      `UPDATE annotations
          SET deleted_at = ?, updated_at = ?, sync_status = 'synced'
        WHERE image_id = ? AND owner_id = ?`,
      [deletedAt, deletedAt, imageId, ownerId],
    );
  }

  async applyPulledFolder(row: SyncFolderRow): Promise<void> {
    const db = await getLocalDatabase();
    // Caso o parent_id remoto ainda não esteja presente localmente por paginação parcial, usa NULL temporariamente
    let safeParentId = row.parentId;
    if (safeParentId) {
      const parentExists = await db.getFirstAsync<{ id: string }>(
        `SELECT id FROM folders WHERE id = ?`,
        [safeParentId],
      );
      if (!parentExists) {
        safeParentId = null;
      }
    }

    await db.runAsync(
      `INSERT INTO folders (
         id, owner_id, parent_id, name, created_at, updated_at, deleted_at, sync_status
       ) VALUES (?, ?, ?, ?, ?, ?, ?, 'synced')
       ON CONFLICT(id) DO UPDATE SET
         parent_id = excluded.parent_id,
         name = excluded.name,
         updated_at = excluded.updated_at,
         deleted_at = excluded.deleted_at,
         sync_status = 'synced'`,
      [
        row.id,
        row.ownerId,
        safeParentId,
        row.name,
        row.createdAt,
        row.updatedAt,
        row.deletedAt,
      ],
    );
  }

  async applyPulledImage(row: SyncImageRow): Promise<void> {
    const db = await getLocalDatabase();
    const folderExists = await db.getFirstAsync<{ id: string }>(
      `SELECT id FROM folders WHERE id = ?`,
      [row.folderId],
    );
    if (!folderExists) {
      return;
    }

    const existing = await this.getLocalImage(row.ownerId, row.id);

    if (row.deletedAt !== null) {
      if (existing?.localUri) {
        await FileSystem.deleteAsync(existing.localUri, {
          idempotent: true,
        }).catch(() => undefined);
      }
      if (existing?.localThumbUri) {
        await FileSystem.deleteAsync(existing.localThumbUri, {
          idempotent: true,
        }).catch(() => undefined);
      }
    }

    const preservedLocalUri =
      row.deletedAt !== null ? null : (existing?.localUri ?? null);
    const preservedThumbUri =
      row.deletedAt !== null ? null : (existing?.localThumbUri ?? null);

    await db.runAsync(
      `INSERT INTO images (
         id, owner_id, folder_id, name, storage_path, thumb_path,
         local_uri, local_thumb_uri, storage_uploaded,
         width, height, size_bytes, created_at, updated_at, deleted_at, sync_status
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, 'synced')
       ON CONFLICT(id) DO UPDATE SET
         folder_id = excluded.folder_id,
         name = excluded.name,
         storage_path = excluded.storage_path,
         thumb_path = excluded.thumb_path,
         local_uri = excluded.local_uri,
         local_thumb_uri = excluded.local_thumb_uri,
         storage_uploaded = 1,
         width = excluded.width,
         height = excluded.height,
         size_bytes = excluded.size_bytes,
         updated_at = excluded.updated_at,
         deleted_at = excluded.deleted_at,
         sync_status = 'synced'`,
      [
        row.id,
        row.ownerId,
        row.folderId,
        row.name,
        row.storagePath,
        row.thumbPath,
        preservedLocalUri,
        preservedThumbUri,
        row.width,
        row.height,
        row.sizeBytes,
        row.createdAt,
        row.updatedAt,
        row.deletedAt,
      ],
    );
  }

  async applyPulledAnnotation(row: SyncAnnotationRow): Promise<void> {
    const db = await getLocalDatabase();
    const imageExists = await db.getFirstAsync<{ id: string }>(
      `SELECT id FROM images WHERE id = ?`,
      [row.imageId],
    );
    if (!imageExists) {
      return;
    }

    const strokesJson = JSON.stringify(row.strokes);
    await db.runAsync(
      `INSERT INTO annotations (
         id, owner_id, image_id, strokes, created_at, updated_at, deleted_at, sync_status
       ) VALUES (?, ?, ?, ?, ?, ?, ?, 'synced')
       ON CONFLICT(image_id) DO UPDATE SET
         id = excluded.id,
         strokes = excluded.strokes,
         updated_at = excluded.updated_at,
         deleted_at = excluded.deleted_at,
         sync_status = 'synced'`,
      [
        row.id,
        row.ownerId,
        row.imageId,
        strokesJson,
        row.createdAt,
        row.updatedAt,
        row.deletedAt,
      ],
    );
  }

  async listImagesMissingThumbCache(
    ownerId: string,
    limit: number,
  ): Promise<SyncImageRow[]> {
    const db = await getLocalDatabase();
    const rows = await db.getAllAsync<{
      id: string;
      owner_id: string;
      folder_id: string;
      name: string;
      storage_path: string;
      thumb_path: string;
      local_uri: string | null;
      local_thumb_uri: string | null;
      storage_uploaded: number;
      width: number;
      height: number;
      size_bytes: number;
      created_at: string;
      updated_at: string;
      deleted_at: string | null;
    }>(
      `SELECT id, owner_id, folder_id, name, storage_path, thumb_path,
              local_uri, local_thumb_uri, storage_uploaded, width, height, size_bytes,
              created_at, updated_at, deleted_at
         FROM images
        WHERE owner_id = ?
          AND deleted_at IS NULL
          AND local_thumb_uri IS NULL
        ORDER BY updated_at DESC
        LIMIT ?`,
      [ownerId, limit],
    );

    return rows.map((row) => ({
      id: row.id,
      ownerId: row.owner_id,
      folderId: row.folder_id,
      name: row.name,
      storagePath: row.storage_path,
      thumbPath: row.thumb_path,
      localUri: row.local_uri,
      localThumbUri: row.local_thumb_uri,
      storageUploaded: row.storage_uploaded === 1,
      width: row.width,
      height: row.height,
      sizeBytes: row.size_bytes,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      deletedAt: row.deleted_at,
    }));
  }

  async listImagesMissingFullCache(
    ownerId: string,
    limit: number,
  ): Promise<SyncImageRow[]> {
    const db = await getLocalDatabase();
    const rows = await db.getAllAsync<{
      id: string;
      owner_id: string;
      folder_id: string;
      name: string;
      storage_path: string;
      thumb_path: string;
      local_uri: string | null;
      local_thumb_uri: string | null;
      storage_uploaded: number;
      width: number;
      height: number;
      size_bytes: number;
      created_at: string;
      updated_at: string;
      deleted_at: string | null;
    }>(
      `SELECT id, owner_id, folder_id, name, storage_path, thumb_path,
              local_uri, local_thumb_uri, storage_uploaded, width, height, size_bytes,
              created_at, updated_at, deleted_at
         FROM images
        WHERE owner_id = ?
          AND deleted_at IS NULL
          AND local_uri IS NULL
        ORDER BY updated_at DESC
        LIMIT ?`,
      [ownerId, limit],
    );

    return rows.map((row) => ({
      id: row.id,
      ownerId: row.owner_id,
      folderId: row.folder_id,
      name: row.name,
      storagePath: row.storage_path,
      thumbPath: row.thumb_path,
      localUri: row.local_uri,
      localThumbUri: row.local_thumb_uri,
      storageUploaded: row.storage_uploaded === 1,
      width: row.width,
      height: row.height,
      sizeBytes: row.size_bytes,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      deletedAt: row.deleted_at,
    }));
  }

  async saveCachedImageUri(params: {
    ownerId: string;
    imageId: string;
    kind: 'thumb' | 'full';
    localFileUri: string;
  }): Promise<void> {
    const db = await getLocalDatabase();
    if (params.kind === 'thumb') {
      await db.runAsync(
        `UPDATE images
            SET local_thumb_uri = ?
          WHERE id = ? AND owner_id = ? AND deleted_at IS NULL`,
        [params.localFileUri, params.imageId, params.ownerId],
      );
    } else {
      await db.runAsync(
        `UPDATE images
            SET local_uri = ?
          WHERE id = ? AND owner_id = ? AND deleted_at IS NULL`,
        [params.localFileUri, params.imageId, params.ownerId],
      );
    }
  }
}
