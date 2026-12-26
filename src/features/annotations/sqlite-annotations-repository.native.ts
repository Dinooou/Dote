import {
  enqueueLocalSyncMutation,
  getLocalDatabase,
} from '@/core/db/sqlite.native';
import {
  type AnnotationsStrokesPayloadV1,
  createEmptyStrokesPayload,
  isValidStrokesPayloadV1,
} from '@/core/supabase/database.types';
import type {
  AnnotationRecord,
  AnnotationsRepository,
} from '@/features/annotations/types';
import { generateUuid } from '@/shared/utils/uuid';

interface SqliteAnnotationRow {
  id: string;
  owner_id: string;
  image_id: string;
  strokes: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

function parseStrokesSafely(rawJson: string): AnnotationsStrokesPayloadV1 {
  try {
    const parsed: unknown = JSON.parse(rawJson);
    if (isValidStrokesPayloadV1(parsed)) {
      return parsed;
    }
  } catch {
    // Fallback defensivo caso ocorra dado inválido
  }
  return createEmptyStrokesPayload();
}

export class SqliteAnnotationsRepository implements AnnotationsRepository {
  async getByImageId(params: {
    ownerId: string;
    imageId: string;
  }): Promise<AnnotationRecord | null> {
    const db = await getLocalDatabase();

    const row = await db.getFirstAsync<SqliteAnnotationRow>(
      `SELECT id, owner_id, image_id, strokes, created_at, updated_at, deleted_at
         FROM annotations
        WHERE image_id = ? AND owner_id = ? AND deleted_at IS NULL`,
      [params.imageId, params.ownerId],
    );

    if (!row) {
      return null;
    }

    return {
      id: row.id,
      ownerId: row.owner_id,
      imageId: row.image_id,
      strokes: parseStrokesSafely(row.strokes),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      deletedAt: row.deleted_at,
    };
  }

  async saveStrokes(params: {
    ownerId: string;
    imageId: string;
    payload: AnnotationsStrokesPayloadV1;
  }): Promise<AnnotationRecord> {
    if (!isValidStrokesPayloadV1(params.payload)) {
      throw new Error('Formato de traços inválido (esperado version: 1).');
    }

    const db = await getLocalDatabase();
    const existing = await db.getFirstAsync<{
      id: string;
      created_at: string;
    }>(
      `SELECT id, created_at FROM annotations WHERE image_id = ? AND owner_id = ?`,
      [params.imageId, params.ownerId],
    );

    const id = existing?.id ?? generateUuid();
    const nowIso = new Date().toISOString();
    const createdAt = existing?.created_at ?? nowIso;
    const strokesJson = JSON.stringify(params.payload);

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `INSERT INTO annotations (
           id,
           owner_id,
           image_id,
           strokes,
           created_at,
           updated_at,
           deleted_at,
           sync_status
         ) VALUES (?, ?, ?, ?, ?, ?, NULL, 'pending')
         ON CONFLICT(image_id) DO UPDATE SET
           strokes = excluded.strokes,
           updated_at = excluded.updated_at,
           deleted_at = NULL,
           sync_status = 'pending'`,
        [id, params.ownerId, params.imageId, strokesJson, createdAt, nowIso],
      );

      await enqueueLocalSyncMutation(db, {
        ownerId: params.ownerId,
        entityType: 'annotation',
        entityId: id,
        operation: 'UPSERT',
        timestampIso: nowIso,
      });
    });

    return {
      id,
      ownerId: params.ownerId,
      imageId: params.imageId,
      strokes: params.payload,
      createdAt,
      updatedAt: nowIso,
      deletedAt: null,
    };
  }
}
