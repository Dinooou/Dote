import type { AnnotationsStrokesPayloadV1 } from '@/core/supabase/database.types';

/**
 * Os 4 estados visíveis exigidos pelo RF09.
 */
export type SyncVisualStatus = 'synced' | 'pending' | 'offline' | 'error';

export interface SyncStateSnapshot {
  status: SyncVisualStatus;
  isOnline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  lastSyncedAt: string | null;
  lastError: string | null;
}

export type SyncEntityType = 'folder' | 'image' | 'annotation';
export type SyncOutboxOperation = 'UPSERT' | 'DELETE_STORAGE';

export interface OutboxEntry {
  seq: number;
  ownerId: string;
  entityType: SyncEntityType;
  entityId: string;
  operation: SyncOutboxOperation;
  attempts: number;
  lastError: string | null;
  createdAt: string;
}

export interface SyncFolderRow {
  id: string;
  ownerId: string;
  parentId: string | null;
  name: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface SyncImageRow {
  id: string;
  ownerId: string;
  folderId: string;
  name: string;
  storagePath: string;
  thumbPath: string;
  localUri: string | null;
  localThumbUri: string | null;
  storageUploaded: boolean;
  width: number;
  height: number;
  sizeBytes: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface SyncAnnotationRow {
  id: string;
  ownerId: string;
  imageId: string;
  strokes: AnnotationsStrokesPayloadV1;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export type SyncMetaKey =
  | 'last_pulled_folders_at'
  | 'last_pulled_images_at'
  | 'last_pulled_annotations_at'
  | 'last_synced_at';

/**
 * Abstração do armazenamento local (SQLite + FileSystem no Android; memória em testes unitários).
 */
export interface SyncLocalStore {
  listOutbox(ownerId: string): Promise<OutboxEntry[]>;
  countOutbox(ownerId: string): Promise<number>;
  removeOutboxSeq(seq: number): Promise<void>;
  removeOutboxForEntity(params: {
    ownerId: string;
    entityType: SyncEntityType;
    entityId: string;
    operation?: SyncOutboxOperation;
  }): Promise<void>;
  recordOutboxError(seq: number, errorMessage: string): Promise<void>;

  getMeta(ownerId: string, key: SyncMetaKey): Promise<string | null>;
  setMeta(ownerId: string, key: SyncMetaKey, value: string): Promise<void>;

  getLocalFolder(
    ownerId: string,
    folderId: string,
  ): Promise<SyncFolderRow | null>;
  getLocalImage(ownerId: string, imageId: string): Promise<SyncImageRow | null>;
  getLocalAnnotation(
    ownerId: string,
    annotationId: string,
  ): Promise<SyncAnnotationRow | null>;
  getLocalAnnotationByImageId(
    ownerId: string,
    imageId: string,
  ): Promise<SyncAnnotationRow | null>;

  markFolderSynced(
    ownerId: string,
    folderId: string,
    serverUpdatedAt: string,
    overrideParentId?: string | null,
    overrideDeletedAt?: string | null,
  ): Promise<void>;

  markImageStorageUploaded(ownerId: string, imageId: string): Promise<void>;
  markImageSynced(
    ownerId: string,
    imageId: string,
    serverUpdatedAt: string,
  ): Promise<void>;
  applyTerminalImageDeletion(
    ownerId: string,
    imageId: string,
    deletedAt: string,
  ): Promise<void>;

  markAnnotationSynced(
    ownerId: string,
    annotationId: string,
    serverUpdatedAt: string,
  ): Promise<void>;
  applyTerminalAnnotationDeletionByImage(
    ownerId: string,
    imageId: string,
    deletedAt: string,
  ): Promise<void>;

  applyPulledFolder(row: SyncFolderRow): Promise<void>;
  applyPulledImage(row: SyncImageRow): Promise<void>;
  applyPulledAnnotation(row: SyncAnnotationRow): Promise<void>;

  listImagesMissingThumbCache(
    ownerId: string,
    limit: number,
  ): Promise<SyncImageRow[]>;
  listImagesMissingFullCache(
    ownerId: string,
    limit: number,
  ): Promise<SyncImageRow[]>;
  saveCachedImageUri(params: {
    ownerId: string;
    imageId: string;
    kind: 'thumb' | 'full';
    localFileUri: string;
  }): Promise<void>;
}

/**
 * Abstração do transporte remoto (Supabase Postgres + Storage; dublê determinístico em testes).
 */
export interface SyncRemoteTransport {
  fetchRemoteFolderById(
    ownerId: string,
    folderId: string,
  ): Promise<SyncFolderRow | null>;
  fetchRemoteImageById(
    ownerId: string,
    imageId: string,
  ): Promise<SyncImageRow | null>;

  upsertFolder(row: SyncFolderRow): Promise<{ updatedAt: string }>;
  upsertImage(row: SyncImageRow): Promise<{ updatedAt: string }>;
  upsertAnnotation(row: SyncAnnotationRow): Promise<{ updatedAt: string }>;

  uploadImageBinaries(row: SyncImageRow): Promise<void>;
  deleteStorageObjects(paths: string[]): Promise<void>;

  pullFoldersSince(
    ownerId: string,
    cursorIso: string | null,
    limit: number,
  ): Promise<SyncFolderRow[]>;
  pullImagesSince(
    ownerId: string,
    cursorIso: string | null,
    limit: number,
  ): Promise<SyncImageRow[]>;
  pullAnnotationsSince(
    ownerId: string,
    cursorIso: string | null,
    limit: number,
  ): Promise<SyncAnnotationRow[]>;

  downloadStorageObjectToCache(params: {
    ownerId: string;
    imageId: string;
    storagePath: string;
    kind: 'thumb' | 'full';
  }): Promise<string | null>;
}

export interface SyncCycleResult {
  pushedCount: number;
  pulledCount: number;
  cachedFilesCount: number;
  healedFolderCyclesCount: number;
  didApplyRemoteChanges: boolean;
}
