import * as FileSystem from 'expo-file-system/legacy';
import { getSupabaseClient } from '@/core/supabase/client';
import {
  type AnnotationRow,
  createEmptyStrokesPayload,
  type FolderRow,
  type ImageRow,
  isValidStrokesPayloadV1,
} from '@/core/supabase/database.types';
import { IMAGES_BUCKET_ID } from '@/core/supabase/storage-paths';
import { getOwnerImagesDirUri } from '@/features/images/sqlite-images-repository.native';
import type {
  SyncAnnotationRow,
  SyncFolderRow,
  SyncImageRow,
  SyncRemoteTransport,
} from '@/features/sync/types';

const BASE64_CHARS =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function decodeBase64ToArrayBuffer(base64: string): ArrayBuffer {
  const clean = base64.replace(/[^A-Za-z0-9+/=]/g, '');
  let bufferLength = Math.floor((clean.length * 3) / 4);
  if (clean.endsWith('==')) {
    bufferLength -= 2;
  } else if (clean.endsWith('=')) {
    bufferLength -= 1;
  }

  const bytes = new Uint8Array(bufferLength);
  let p = 0;

  for (let i = 0; i < clean.length; i += 4) {
    const enc1 = BASE64_CHARS.indexOf(clean.charAt(i));
    const enc2 = BASE64_CHARS.indexOf(clean.charAt(i + 1));
    const enc3 =
      clean.charAt(i + 2) === '='
        ? 64
        : BASE64_CHARS.indexOf(clean.charAt(i + 2));
    const enc4 =
      clean.charAt(i + 3) === '='
        ? 64
        : BASE64_CHARS.indexOf(clean.charAt(i + 3));

    const chr1 = (enc1 << 2) | (enc2 >> 4);
    const chr2 = ((enc2 & 15) << 4) | (enc3 >> 2);
    const chr3 = ((enc3 & 3) << 6) | enc4;

    bytes[p++] = chr1;
    if (enc3 !== 64 && p < bufferLength) {
      bytes[p++] = chr2;
    }
    if (enc4 !== 64 && p < bufferLength) {
      bytes[p++] = chr3;
    }
  }

  return bytes.buffer;
}

function inferContentType(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith('.webp')) {
    return 'image/webp';
  }
  if (lower.endsWith('.png')) {
    return 'image/png';
  }
  return 'image/jpeg';
}

function extractExtension(path: string): string {
  const idx = path.lastIndexOf('.');
  if (idx < 0 || idx === path.length - 1) {
    return 'jpg';
  }
  return path.slice(idx + 1).toLowerCase();
}

function mapFolderFromDb(r: FolderRow): SyncFolderRow {
  return {
    id: r.id,
    ownerId: r.owner_id,
    parentId: r.parent_id,
    name: r.name,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    deletedAt: r.deleted_at,
  };
}

function mapImageFromDb(r: ImageRow): SyncImageRow {
  return {
    id: r.id,
    ownerId: r.owner_id,
    folderId: r.folder_id,
    name: r.name,
    storagePath: r.storage_path,
    thumbPath: r.thumb_path,
    localUri: null,
    localThumbUri: null,
    storageUploaded: true,
    width: r.width,
    height: r.height,
    sizeBytes: r.size_bytes,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    deletedAt: r.deleted_at,
  };
}

function mapAnnotationFromDb(r: AnnotationRow): SyncAnnotationRow {
  return {
    id: r.id,
    ownerId: r.owner_id,
    imageId: r.image_id,
    strokes: isValidStrokesPayloadV1(r.strokes)
      ? r.strokes
      : createEmptyStrokesPayload(),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    deletedAt: r.deleted_at,
  };
}

export class SupabaseSyncTransport implements SyncRemoteTransport {
  async fetchRemoteFolderById(
    ownerId: string,
    folderId: string,
  ): Promise<SyncFolderRow | null> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('folders')
      .select('*')
      .eq('id', folderId)
      .eq('owner_id', ownerId)
      .maybeSingle();

    if (error) {
      throw error;
    }
    return data ? mapFolderFromDb(data) : null;
  }

  async fetchRemoteImageById(
    ownerId: string,
    imageId: string,
  ): Promise<SyncImageRow | null> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('images')
      .select('*')
      .eq('id', imageId)
      .eq('owner_id', ownerId)
      .maybeSingle();

    if (error) {
      throw error;
    }
    return data ? mapImageFromDb(data) : null;
  }

  async upsertFolder(row: SyncFolderRow): Promise<{ updatedAt: string }> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('folders')
      .upsert(
        {
          id: row.id,
          owner_id: row.ownerId,
          parent_id: row.parentId,
          name: row.name,
          created_at: row.createdAt,
          deleted_at: row.deletedAt,
        },
        { onConflict: 'id' },
      )
      .select('updated_at')
      .single();

    if (error || !data) {
      throw error ?? new Error('Sem resposta ao sincronizar pasta.');
    }
    return { updatedAt: data.updated_at };
  }

  async upsertImage(row: SyncImageRow): Promise<{ updatedAt: string }> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('images')
      .upsert(
        {
          id: row.id,
          owner_id: row.ownerId,
          folder_id: row.folderId,
          name: row.name,
          storage_path: row.storagePath,
          thumb_path: row.thumbPath,
          width: row.width,
          height: row.height,
          size_bytes: row.sizeBytes,
          created_at: row.createdAt,
          deleted_at: row.deletedAt,
        },
        { onConflict: 'id' },
      )
      .select('updated_at')
      .single();

    if (error || !data) {
      throw error ?? new Error('Sem resposta ao sincronizar imagem.');
    }
    return { updatedAt: data.updated_at };
  }

  async upsertAnnotation(
    row: SyncAnnotationRow,
  ): Promise<{ updatedAt: string }> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('annotations')
      .upsert(
        {
          id: row.id,
          owner_id: row.ownerId,
          image_id: row.imageId,
          strokes: row.strokes,
          created_at: row.createdAt,
          deleted_at: row.deletedAt,
        },
        { onConflict: 'image_id' },
      )
      .select('updated_at')
      .single();

    if (error || !data) {
      throw error ?? new Error('Sem resposta ao sincronizar anotação.');
    }
    return { updatedAt: data.updated_at };
  }

  async uploadImageBinaries(row: SyncImageRow): Promise<void> {
    if (!row.localUri || !row.localThumbUri) {
      throw new Error(
        'Arquivo local da imagem não encontrado no aparelho para upload.',
      );
    }

    const supabase = getSupabaseClient();

    const [mainBase64, thumbBase64] = await Promise.all([
      FileSystem.readAsStringAsync(row.localUri, {
        encoding: FileSystem.EncodingType.Base64,
      }),
      FileSystem.readAsStringAsync(row.localThumbUri, {
        encoding: FileSystem.EncodingType.Base64,
      }),
    ]);

    const mainBuffer = decodeBase64ToArrayBuffer(mainBase64);
    const thumbBuffer = decodeBase64ToArrayBuffer(thumbBase64);

    const { error: thumbErr } = await supabase.storage
      .from(IMAGES_BUCKET_ID)
      .upload(row.thumbPath, thumbBuffer, {
        contentType: inferContentType(row.thumbPath),
        upsert: true,
      });
    if (thumbErr) {
      throw thumbErr;
    }

    const { error: mainErr } = await supabase.storage
      .from(IMAGES_BUCKET_ID)
      .upload(row.storagePath, mainBuffer, {
        contentType: inferContentType(row.storagePath),
        upsert: true,
      });
    if (mainErr) {
      throw mainErr;
    }
  }

  async deleteStorageObjects(paths: string[]): Promise<void> {
    const valid = paths.filter((p) => p && p.trim().length > 0);
    if (valid.length === 0) {
      return;
    }
    const supabase = getSupabaseClient();
    const { error } = await supabase.storage
      .from(IMAGES_BUCKET_ID)
      .remove(valid);
    if (error) {
      throw error;
    }
  }

  async pullFoldersSince(
    ownerId: string,
    cursorIso: string | null,
    limit: number,
  ): Promise<SyncFolderRow[]> {
    const supabase = getSupabaseClient();
    let query = supabase
      .from('folders')
      .select('*')
      .eq('owner_id', ownerId)
      .order('updated_at', { ascending: true })
      .order('id', { ascending: true })
      .limit(limit);

    if (cursorIso) {
      query = query.gte('updated_at', cursorIso);
    }

    const { data, error } = await query;
    if (error) {
      throw error;
    }
    return (data ?? []).map(mapFolderFromDb);
  }

  async pullImagesSince(
    ownerId: string,
    cursorIso: string | null,
    limit: number,
  ): Promise<SyncImageRow[]> {
    const supabase = getSupabaseClient();
    let query = supabase
      .from('images')
      .select('*')
      .eq('owner_id', ownerId)
      .order('updated_at', { ascending: true })
      .order('id', { ascending: true })
      .limit(limit);

    if (cursorIso) {
      query = query.gte('updated_at', cursorIso);
    }

    const { data, error } = await query;
    if (error) {
      throw error;
    }
    return (data ?? []).map(mapImageFromDb);
  }

  async pullAnnotationsSince(
    ownerId: string,
    cursorIso: string | null,
    limit: number,
  ): Promise<SyncAnnotationRow[]> {
    const supabase = getSupabaseClient();
    let query = supabase
      .from('annotations')
      .select('*')
      .eq('owner_id', ownerId)
      .order('updated_at', { ascending: true })
      .order('id', { ascending: true })
      .limit(limit);

    if (cursorIso) {
      query = query.gte('updated_at', cursorIso);
    }

    const { data, error } = await query;
    if (error) {
      throw error;
    }
    return (data ?? []).map(mapAnnotationFromDb);
  }

  async downloadStorageObjectToCache(params: {
    ownerId: string;
    imageId: string;
    storagePath: string;
    kind: 'thumb' | 'full';
  }): Promise<string | null> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.storage
      .from(IMAGES_BUCKET_ID)
      .createSignedUrl(params.storagePath, 180);

    if (error || !data?.signedUrl) {
      return null;
    }

    const ownerDir = getOwnerImagesDirUri(params.ownerId);
    await FileSystem.makeDirectoryAsync(ownerDir, { intermediates: true });

    const ext = extractExtension(params.storagePath);
    const suffix = params.kind === 'thumb' ? '_thumb' : '';
    const targetUri = `${ownerDir}${params.imageId}${suffix}.${ext}`;

    const result = await FileSystem.downloadAsync(data.signedUrl, targetUri);
    if (result.status >= 200 && result.status < 300) {
      return targetUri;
    }
    return null;
  }
}
