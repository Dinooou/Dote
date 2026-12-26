import * as SQLite from 'expo-sqlite';
import { notifyLocalMutation } from '@/core/db/mutation-events';

const DATABASE_NAME = 'dote_offline_v1.db';

let databasePromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function initializeSchema(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS folders (
      id TEXT PRIMARY KEY NOT NULL,
      owner_id TEXT NOT NULL,
      parent_id TEXT NULL REFERENCES folders(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT NULL,
      sync_status TEXT NOT NULL DEFAULT 'pending'
    );

    CREATE INDEX IF NOT EXISTS idx_local_folders_owner_parent
      ON folders (owner_id, parent_id);
    CREATE INDEX IF NOT EXISTS idx_local_folders_owner_updated
      ON folders (owner_id, updated_at);

    CREATE TABLE IF NOT EXISTS images (
      id TEXT PRIMARY KEY NOT NULL,
      owner_id TEXT NOT NULL,
      folder_id TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      storage_path TEXT NOT NULL,
      thumb_path TEXT NOT NULL,
      local_uri TEXT NULL,
      local_thumb_uri TEXT NULL,
      storage_uploaded INTEGER NOT NULL DEFAULT 0,
      width INTEGER NOT NULL,
      height INTEGER NOT NULL,
      size_bytes INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT NULL,
      sync_status TEXT NOT NULL DEFAULT 'pending'
    );

    CREATE INDEX IF NOT EXISTS idx_local_images_owner_folder
      ON images (owner_id, folder_id);
    CREATE INDEX IF NOT EXISTS idx_local_images_owner_updated
      ON images (owner_id, updated_at);

    CREATE TABLE IF NOT EXISTS annotations (
      id TEXT PRIMARY KEY NOT NULL,
      owner_id TEXT NOT NULL,
      image_id TEXT NOT NULL UNIQUE REFERENCES images(id) ON DELETE CASCADE,
      strokes TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT NULL,
      sync_status TEXT NOT NULL DEFAULT 'pending'
    );

    CREATE INDEX IF NOT EXISTS idx_local_annotations_owner_image
      ON annotations (owner_id, image_id);

    CREATE TABLE IF NOT EXISTS sync_outbox (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      operation TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_local_outbox_owner_entity
      ON sync_outbox (owner_id, entity_type, entity_id);

    CREATE TABLE IF NOT EXISTS sync_meta (
      owner_id TEXT NOT NULL,
      meta_key TEXT NOT NULL,
      meta_value TEXT NOT NULL,
      PRIMARY KEY (owner_id, meta_key)
    );
  `);

  // Migração local idempotente para aparelhos que criaram o banco antes da Fase 6
  const imageCols = await db.getAllAsync<{ name: string }>(
    `PRAGMA table_info(images)`,
  );
  const hasStorageUploaded = imageCols.some(
    (c) => c.name === 'storage_uploaded',
  );
  if (!hasStorageUploaded) {
    await db.execAsync(
      `ALTER TABLE images ADD COLUMN storage_uploaded INTEGER NOT NULL DEFAULT 0;`,
    );
  }
}

/**
 * Abre e inicializa (uma única vez por execução) o banco SQLite local do celular.
 * Este módulo é importado exclusivamente por arquivos `.native.ts`, evitando carregar
 * `wa-sqlite.wasm` na versão Web.
 */
export function getLocalDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!databasePromise) {
    databasePromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DATABASE_NAME);
      await initializeSchema(db);
      return db;
    })().catch((err) => {
      databasePromise = null;
      throw err;
    });
  }

  return databasePromise;
}

/**
 * Enfileira (com coalescência por entidade e operação) uma mutação local na `sync_outbox`
 * e notifica o motor de sincronização da Fase 6.
 */
export async function enqueueLocalSyncMutation(
  db: SQLite.SQLiteDatabase,
  params: {
    ownerId: string;
    entityType: 'folder' | 'image' | 'annotation';
    entityId: string;
    operation: 'UPSERT' | 'DELETE_STORAGE';
    timestampIso: string;
  },
): Promise<void> {
  await db.runAsync(
    `DELETE FROM sync_outbox
      WHERE owner_id = ? AND entity_type = ? AND entity_id = ? AND operation = ?`,
    [params.ownerId, params.entityType, params.entityId, params.operation],
  );

  await db.runAsync(
    `INSERT INTO sync_outbox (owner_id, entity_type, entity_id, operation, created_at)
     VALUES (?, ?, ?, ?, ?)`,
    [
      params.ownerId,
      params.entityType,
      params.entityId,
      params.operation,
      params.timestampIso,
    ],
  );

  notifyLocalMutation(params.ownerId);
}
