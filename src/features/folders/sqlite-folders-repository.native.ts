import * as FileSystem from 'expo-file-system/legacy';
import {
  enqueueLocalSyncMutation,
  getLocalDatabase,
} from '@/core/db/sqlite.native';
import {
  type AnnotationTimestampRef,
  type ImageTimestampRef,
  buildFolderBreadcrumbs,
  buildFolderListItems,
  buildMoveCandidates,
  canMoveFolderToTarget,
  collectDescendantFolderIds,
  computeEffectiveFolderTimestamps,
  validateFolderName,
} from '@/features/folders/folder-tree';
import type {
  DeletedSubtreeSnapshot,
  FolderBreadcrumbItem,
  FolderListItem,
  FolderMoveCandidate,
  FolderRecord,
  FoldersRepository,
} from '@/features/folders/types';
import { generateUuid } from '@/shared/utils/uuid';

interface SqliteFolderRow {
  id: string;
  owner_id: string;
  parent_id: string | null;
  name: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

interface SqliteImageRefRow {
  id: string;
  folder_id: string;
  updated_at: string;
  deleted_at: string | null;
}

interface SqliteAnnotationRefRow {
  id: string;
  image_id: string;
  updated_at: string;
  deleted_at: string | null;
}

function mapRowToFolder(row: SqliteFolderRow): FolderRecord {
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

export class SqliteFoldersRepository implements FoldersRepository {
  private async loadWorkspaceGraph(ownerId: string): Promise<{
    folders: FolderRecord[];
    images: ImageTimestampRef[];
    annotations: AnnotationTimestampRef[];
  }> {
    const db = await getLocalDatabase();

    const [folderRows, imageRows, annotationRows] = await Promise.all([
      db.getAllAsync<SqliteFolderRow>(
        `SELECT id, owner_id, parent_id, name, created_at, updated_at, deleted_at
           FROM folders
          WHERE owner_id = ? AND deleted_at IS NULL`,
        [ownerId],
      ),
      db.getAllAsync<SqliteImageRefRow>(
        `SELECT id, folder_id, updated_at, deleted_at
           FROM images
          WHERE owner_id = ? AND deleted_at IS NULL`,
        [ownerId],
      ),
      db.getAllAsync<SqliteAnnotationRefRow>(
        `SELECT id, image_id, updated_at, deleted_at
           FROM annotations
          WHERE owner_id = ? AND deleted_at IS NULL`,
        [ownerId],
      ),
    ]);

    return {
      folders: folderRows.map(mapRowToFolder),
      images: imageRows.map((r) => ({
        id: r.id,
        folderId: r.folder_id,
        updatedAt: r.updated_at,
        deletedAt: r.deleted_at,
      })),
      annotations: annotationRows.map((r) => ({
        id: r.id,
        imageId: r.image_id,
        updatedAt: r.updated_at,
        deletedAt: r.deleted_at,
      })),
    };
  }

  async listChildren(params: {
    ownerId: string;
    parentId: string | null;
  }): Promise<FolderListItem[]> {
    const graph = await this.loadWorkspaceGraph(params.ownerId);
    return buildFolderListItems({
      folders: graph.folders,
      parentId: params.parentId,
      images: graph.images,
      annotations: graph.annotations,
    });
  }

  async getFolderContext(params: {
    ownerId: string;
    folderId: string;
  }): Promise<{
    folder: FolderListItem | null;
    breadcrumbs: FolderBreadcrumbItem[];
  }> {
    const graph = await this.loadWorkspaceGraph(params.ownerId);
    const target = graph.folders.find((f) => f.id === params.folderId) ?? null;

    if (!target) {
      return { folder: null, breadcrumbs: [] };
    }

    const effectiveMap = computeEffectiveFolderTimestamps(graph);
    const directSubfolderCount = graph.folders.filter(
      (f) => f.parentId === target.id,
    ).length;

    return {
      folder: {
        ...target,
        effectiveUpdatedAt: effectiveMap.get(target.id) ?? target.updatedAt,
        directSubfolderCount,
      },
      breadcrumbs: buildFolderBreadcrumbs(graph.folders, target.id),
    };
  }

  async listMoveCandidates(params: {
    ownerId: string;
    movingFolderId: string;
  }): Promise<FolderMoveCandidate[]> {
    const graph = await this.loadWorkspaceGraph(params.ownerId);
    return buildMoveCandidates(graph.folders, params.movingFolderId);
  }

  async createFolder(params: {
    ownerId: string;
    parentId: string | null;
    name: string;
  }): Promise<FolderRecord> {
    const validation = validateFolderName(params.name);
    if (!validation.isValid) {
      throw new Error(validation.errorMessage ?? 'Nome de pasta inválido.');
    }

    const db = await getLocalDatabase();

    if (params.parentId !== null) {
      const parentRow = await db.getFirstAsync<{ id: string }>(
        `SELECT id FROM folders WHERE id = ? AND owner_id = ? AND deleted_at IS NULL`,
        [params.parentId, params.ownerId],
      );
      if (!parentRow) {
        throw new Error('A pasta pai selecionada não existe.');
      }
    }

    const id = generateUuid();
    const nowIso = new Date().toISOString();

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `INSERT INTO folders (id, owner_id, parent_id, name, created_at, updated_at, deleted_at, sync_status)
         VALUES (?, ?, ?, ?, ?, ?, NULL, 'pending')`,
        [
          id,
          params.ownerId,
          params.parentId,
          validation.normalizedName,
          nowIso,
          nowIso,
        ],
      );

      await enqueueLocalSyncMutation(db, {
        ownerId: params.ownerId,
        entityType: 'folder',
        entityId: id,
        operation: 'UPSERT',
        timestampIso: nowIso,
      });
    });

    return {
      id,
      ownerId: params.ownerId,
      parentId: params.parentId,
      name: validation.normalizedName,
      createdAt: nowIso,
      updatedAt: nowIso,
      deletedAt: null,
    };
  }

  async renameFolder(params: {
    ownerId: string;
    folderId: string;
    newName: string;
  }): Promise<void> {
    const validation = validateFolderName(params.newName);
    if (!validation.isValid) {
      throw new Error(validation.errorMessage ?? 'Nome de pasta inválido.');
    }

    const db = await getLocalDatabase();
    const nowIso = new Date().toISOString();

    await db.withTransactionAsync(async () => {
      const result = await db.runAsync(
        `UPDATE folders
            SET name = ?, updated_at = ?, sync_status = 'pending'
          WHERE id = ? AND owner_id = ? AND deleted_at IS NULL`,
        [validation.normalizedName, nowIso, params.folderId, params.ownerId],
      );

      if (result.changes === 0) {
        throw new Error('Pasta não encontrada para renomear.');
      }

      await enqueueLocalSyncMutation(db, {
        ownerId: params.ownerId,
        entityType: 'folder',
        entityId: params.folderId,
        operation: 'UPSERT',
        timestampIso: nowIso,
      });
    });
  }

  async moveFolder(params: {
    ownerId: string;
    folderId: string;
    targetParentId: string | null;
  }): Promise<void> {
    const graph = await this.loadWorkspaceGraph(params.ownerId);
    const check = canMoveFolderToTarget(
      graph.folders,
      params.folderId,
      params.targetParentId,
    );

    if (!check.allowed) {
      throw new Error(check.reason ?? 'Movimentação de pasta inválida.');
    }

    const db = await getLocalDatabase();
    const nowIso = new Date().toISOString();

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `UPDATE folders
            SET parent_id = ?, updated_at = ?, sync_status = 'pending'
          WHERE id = ? AND owner_id = ? AND deleted_at IS NULL`,
        [params.targetParentId, nowIso, params.folderId, params.ownerId],
      );

      await enqueueLocalSyncMutation(db, {
        ownerId: params.ownerId,
        entityType: 'folder',
        entityId: params.folderId,
        operation: 'UPSERT',
        timestampIso: nowIso,
      });
    });
  }

  async softDeleteFolderSubtree(params: {
    ownerId: string;
    folderId: string;
  }): Promise<DeletedSubtreeSnapshot> {
    const graph = await this.loadWorkspaceGraph(params.ownerId);
    const rootFolder =
      graph.folders.find((f) => f.id === params.folderId) ?? null;

    if (!rootFolder) {
      throw new Error('A pasta selecionada não existe ou já foi excluída.');
    }

    const descendants = collectDescendantFolderIds(
      graph.folders,
      params.folderId,
    );
    const folderIds = [params.folderId, ...descendants];
    const folderIdSet = new Set(folderIds);

    const affectedImages = graph.images.filter((img) =>
      folderIdSet.has(img.folderId),
    );
    const imageIds = affectedImages.map((img) => img.id);
    const imageIdSet = new Set(imageIds);

    const affectedAnnotations = graph.annotations.filter((ann) =>
      imageIdSet.has(ann.imageId),
    );
    const annotationIds = affectedAnnotations.map((ann) => ann.id);

    const deletedAt = new Date().toISOString();
    const db = await getLocalDatabase();

    await db.withTransactionAsync(async () => {
      for (const fId of folderIds) {
        await db.runAsync(
          `UPDATE folders
              SET deleted_at = ?, updated_at = ?, sync_status = 'pending'
            WHERE id = ? AND owner_id = ?`,
          [deletedAt, deletedAt, fId, params.ownerId],
        );
        await enqueueLocalSyncMutation(db, {
          ownerId: params.ownerId,
          entityType: 'folder',
          entityId: fId,
          operation: 'UPSERT',
          timestampIso: deletedAt,
        });
      }

      for (const imgId of imageIds) {
        await db.runAsync(
          `UPDATE images
              SET deleted_at = ?, updated_at = ?, sync_status = 'pending'
            WHERE id = ? AND owner_id = ?`,
          [deletedAt, deletedAt, imgId, params.ownerId],
        );
        await enqueueLocalSyncMutation(db, {
          ownerId: params.ownerId,
          entityType: 'image',
          entityId: imgId,
          operation: 'UPSERT',
          timestampIso: deletedAt,
        });
      }

      for (const annId of annotationIds) {
        await db.runAsync(
          `UPDATE annotations
              SET deleted_at = ?, updated_at = ?, sync_status = 'pending'
            WHERE id = ? AND owner_id = ?`,
          [deletedAt, deletedAt, annId, params.ownerId],
        );
        await enqueueLocalSyncMutation(db, {
          ownerId: params.ownerId,
          entityType: 'annotation',
          entityId: annId,
          operation: 'UPSERT',
          timestampIso: deletedAt,
        });
      }
    });

    return {
      rootFolderId: rootFolder.id,
      rootFolderName: rootFolder.name,
      deletedAt,
      folderIds,
      imageIds,
      annotationIds,
    };
  }

  async restoreFolderSubtree(params: {
    ownerId: string;
    snapshot: DeletedSubtreeSnapshot;
  }): Promise<void> {
    const db = await getLocalDatabase();
    const nowIso = new Date().toISOString();
    const { folderIds, imageIds, annotationIds, deletedAt } = params.snapshot;

    await db.withTransactionAsync(async () => {
      for (const fId of folderIds) {
        await db.runAsync(
          `UPDATE folders
              SET deleted_at = NULL, updated_at = ?, sync_status = 'pending'
            WHERE id = ? AND owner_id = ? AND deleted_at = ?`,
          [nowIso, fId, params.ownerId, deletedAt],
        );
        await enqueueLocalSyncMutation(db, {
          ownerId: params.ownerId,
          entityType: 'folder',
          entityId: fId,
          operation: 'UPSERT',
          timestampIso: nowIso,
        });
      }

      for (const imgId of imageIds) {
        await db.runAsync(
          `UPDATE images
              SET deleted_at = NULL, updated_at = ?, sync_status = 'pending'
            WHERE id = ? AND owner_id = ? AND deleted_at = ?`,
          [nowIso, imgId, params.ownerId, deletedAt],
        );
        await enqueueLocalSyncMutation(db, {
          ownerId: params.ownerId,
          entityType: 'image',
          entityId: imgId,
          operation: 'UPSERT',
          timestampIso: nowIso,
        });
      }

      for (const annId of annotationIds) {
        await db.runAsync(
          `UPDATE annotations
              SET deleted_at = NULL, updated_at = ?, sync_status = 'pending'
            WHERE id = ? AND owner_id = ? AND deleted_at = ?`,
          [nowIso, annId, params.ownerId, deletedAt],
        );
        await enqueueLocalSyncMutation(db, {
          ownerId: params.ownerId,
          entityType: 'annotation',
          entityId: annId,
          operation: 'UPSERT',
          timestampIso: nowIso,
        });
      }
    });
  }

  async purgeDeletedSubtreeBinaries(params: {
    ownerId: string;
    snapshot: DeletedSubtreeSnapshot;
  }): Promise<void> {
    if (params.snapshot.imageIds.length === 0) {
      return;
    }

    const db = await getLocalDatabase();
    const nowIso = new Date().toISOString();

    for (const imgId of params.snapshot.imageIds) {
      const row = await db.getFirstAsync<{
        deleted_at: string | null;
        local_uri: string | null;
        local_thumb_uri: string | null;
      }>(
        `SELECT deleted_at, local_uri, local_thumb_uri
           FROM images
          WHERE id = ? AND owner_id = ?`,
        [imgId, params.ownerId],
      );

      if (!row || row.deleted_at === null) {
        continue;
      }

      if (row.local_uri) {
        await FileSystem.deleteAsync(row.local_uri, { idempotent: true });
      }
      if (row.local_thumb_uri) {
        await FileSystem.deleteAsync(row.local_thumb_uri, { idempotent: true });
      }

      await db.withTransactionAsync(async () => {
        await db.runAsync(
          `UPDATE images
              SET local_uri = NULL, local_thumb_uri = NULL
            WHERE id = ? AND owner_id = ? AND deleted_at IS NOT NULL`,
          [imgId, params.ownerId],
        );
        await enqueueLocalSyncMutation(db, {
          ownerId: params.ownerId,
          entityType: 'image',
          entityId: imgId,
          operation: 'DELETE_STORAGE',
          timestampIso: nowIso,
        });
      });
    }
  }
}
