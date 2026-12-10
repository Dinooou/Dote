import { getSupabaseClient } from '@/core/supabase/client';
import type { ImageRow } from '@/core/supabase/database.types';
import {
  IMAGES_BUCKET_ID,
  buildImageStoragePaths,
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

const SIGNED_URL_TTL_SECONDS = 3600;
const SIGNED_URL_SAFETY_MARGIN_MS = 120_000;

interface CachedSignedUrl {
  url: string;
  expiresAtMs: number;
}

const signedUrlCache = new Map<string, CachedSignedUrl>();

async function uriToBlob(uri: string): Promise<Blob> {
  const response = await fetch(uri);
  if (!response.ok) {
    throw new Error('Não foi possível ler os dados da imagem selecionada.');
  }
  return response.blob();
}

async function resolveSignedUrlsMap(
  paths: string[],
): Promise<Map<string, string>> {
  const nowMs = Date.now();
  const result = new Map<string, string>();
  const missingPaths: string[] = [];

  for (const path of paths) {
    if (!path) {
      continue;
    }
    const cached = signedUrlCache.get(path);
    if (cached && cached.expiresAtMs - SIGNED_URL_SAFETY_MARGIN_MS > nowMs) {
      result.set(path, cached.url);
    } else {
      missingPaths.push(path);
    }
  }

  if (missingPaths.length === 0) {
    return result;
  }

  const uniqueMissing = [...new Set(missingPaths)];
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.storage
    .from(IMAGES_BUCKET_ID)
    .createSignedUrls(uniqueMissing, SIGNED_URL_TTL_SECONDS);

  if (!error && data) {
    const expiresAtMs = nowMs + SIGNED_URL_TTL_SECONDS * 1000;
    for (const entry of data) {
      if (entry.path && entry.signedUrl) {
        signedUrlCache.set(entry.path, {
          url: entry.signedUrl,
          expiresAtMs,
        });
        result.set(entry.path, entry.signedUrl);
      }
    }
  }

  return result;
}

function mapDbImageToListItem(params: {
  row: ImageRow;
  annotationUpdatedAt: string | null;
  signedUrls: Map<string, string>;
}): ImageListItem {
  const { row, annotationUpdatedAt, signedUrls } = params;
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
    effectiveUpdatedAt: computeEffectiveImageUpdatedAt({
      imageUpdatedAt: row.updated_at,
      annotationUpdatedAt,
      annotationDeletedAt: null,
    }),
    thumbnailUrl: signedUrls.get(row.thumb_path) ?? null,
    fullImageUrl: signedUrls.get(row.storage_path) ?? null,
  };
}

export class SupabaseImagesRepository implements ImagesRepository {
  async listByFolder(params: {
    ownerId: string;
    folderId: string;
  }): Promise<ImageListItem[]> {
    const supabase = getSupabaseClient();

    const { data: imageRows, error } = await supabase
      .from('images')
      .select('*')
      .eq('owner_id', params.ownerId)
      .eq('folder_id', params.folderId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    if (error) {
      throw new Error('Não foi possível carregar as imagens desta pasta.');
    }

    const rows = imageRows ?? [];
    if (rows.length === 0) {
      return [];
    }

    const imageIds = rows.map((r) => r.id);
    const thumbPaths = rows.map((r) => r.thumb_path);

    const [annotationsRes, signedUrls] = await Promise.all([
      supabase
        .from('annotations')
        .select('image_id, updated_at')
        .eq('owner_id', params.ownerId)
        .in('image_id', imageIds)
        .is('deleted_at', null),
      resolveSignedUrlsMap(thumbPaths),
    ]);

    const annByImageId = new Map<string, string>();
    for (const ann of annotationsRes.data ?? []) {
      annByImageId.set(ann.image_id, ann.updated_at);
    }

    return rows.map((row) =>
      mapDbImageToListItem({
        row,
        annotationUpdatedAt: annByImageId.get(row.id) ?? null,
        signedUrls,
      }),
    );
  }

  async getImageById(params: {
    ownerId: string;
    imageId: string;
  }): Promise<ImageListItem | null> {
    const supabase = getSupabaseClient();

    const { data: row, error } = await supabase
      .from('images')
      .select('*')
      .eq('id', params.imageId)
      .eq('owner_id', params.ownerId)
      .is('deleted_at', null)
      .maybeSingle();

    if (error) {
      throw new Error('Não foi possível carregar os dados da imagem.');
    }
    if (!row) {
      return null;
    }

    const [annRes, signedUrls] = await Promise.all([
      supabase
        .from('annotations')
        .select('updated_at')
        .eq('image_id', row.id)
        .eq('owner_id', params.ownerId)
        .is('deleted_at', null)
        .maybeSingle(),
      resolveSignedUrlsMap([row.thumb_path, row.storage_path]),
    ]);

    return mapDbImageToListItem({
      row,
      annotationUpdatedAt: annRes.data?.updated_at ?? null,
      signedUrls,
    });
  }

  async listTargetFoldersForMove(params: {
    ownerId: string;
    currentFolderId: string;
  }): Promise<ImageFolderTargetOption[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('folders')
      .select('*')
      .eq('owner_id', params.ownerId)
      .is('deleted_at', null);

    if (error) {
      throw new Error('Não foi possível carregar a lista de pastas.');
    }

    const folders: FolderRecord[] = (data ?? []).map((r) => ({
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

    const imageId = generateUuid();
    const { storagePath, thumbPath } = buildImageStoragePaths({
      ownerId: params.ownerId,
      imageId,
      extension: params.processed.extension,
    });

    const [mainBlob, thumbBlob] = await Promise.all([
      uriToBlob(params.processed.mainUri),
      uriToBlob(params.processed.thumbUri),
    ]);

    const supabase = getSupabaseClient();

    const [mainUpload, thumbUpload] = await Promise.all([
      supabase.storage.from(IMAGES_BUCKET_ID).upload(storagePath, mainBlob, {
        contentType: 'image/jpeg',
        upsert: true,
      }),
      supabase.storage.from(IMAGES_BUCKET_ID).upload(thumbPath, thumbBlob, {
        contentType: 'image/jpeg',
        upsert: true,
      }),
    ]);

    if (mainUpload.error || thumbUpload.error) {
      await supabase.storage
        .from(IMAGES_BUCKET_ID)
        .remove([storagePath, thumbPath])
        .catch(() => undefined);
      throw new Error(
        'Não foi possível enviar a imagem para o armazenamento seguro.',
      );
    }

    const { data: insertedRow, error: insertError } = await supabase
      .from('images')
      .insert({
        id: imageId,
        owner_id: params.ownerId,
        folder_id: params.folderId,
        name: validation.normalizedName,
        storage_path: storagePath,
        thumb_path: thumbPath,
        width: params.processed.width,
        height: params.processed.height,
        size_bytes: mainBlob.size,
      })
      .select('*')
      .single();

    if (insertError || !insertedRow) {
      await supabase.storage
        .from(IMAGES_BUCKET_ID)
        .remove([storagePath, thumbPath])
        .catch(() => undefined);
      throw new Error('Não foi possível salvar os metadados da imagem.');
    }

    const signedUrls = await resolveSignedUrlsMap([thumbPath, storagePath]);

    return mapDbImageToListItem({
      row: insertedRow,
      annotationUpdatedAt: null,
      signedUrls,
    });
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

    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('images')
      .update({ name: validation.normalizedName })
      .eq('id', params.imageId)
      .eq('owner_id', params.ownerId)
      .is('deleted_at', null);

    if (error) {
      throw new Error('Não foi possível renomear a imagem.');
    }
  }

  async moveImage(params: {
    ownerId: string;
    imageId: string;
    targetFolderId: string;
  }): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('images')
      .update({ folder_id: params.targetFolderId })
      .eq('id', params.imageId)
      .eq('owner_id', params.ownerId)
      .is('deleted_at', null);

    if (error) {
      throw new Error('Não foi possível mover a imagem.');
    }
  }

  async softDeleteImage(params: {
    ownerId: string;
    imageId: string;
  }): Promise<DeletedImageSnapshot> {
    const supabase = getSupabaseClient();

    const { data: row, error: fetchError } = await supabase
      .from('images')
      .select('*')
      .eq('id', params.imageId)
      .eq('owner_id', params.ownerId)
      .is('deleted_at', null)
      .maybeSingle();

    if (fetchError || !row) {
      throw new Error('A imagem selecionada não existe ou já foi excluída.');
    }

    const { data: annRow } = await supabase
      .from('annotations')
      .select('id')
      .eq('image_id', row.id)
      .eq('owner_id', params.ownerId)
      .is('deleted_at', null)
      .maybeSingle();

    const deletedAt = new Date().toISOString();

    const { error: delError } = await supabase
      .from('images')
      .update({ deleted_at: deletedAt })
      .eq('id', row.id)
      .eq('owner_id', params.ownerId);

    if (delError) {
      throw new Error('Não foi possível excluir a imagem.');
    }

    if (annRow) {
      await supabase
        .from('annotations')
        .update({ deleted_at: deletedAt })
        .eq('id', annRow.id)
        .eq('owner_id', params.ownerId);
    }

    return {
      imageId: row.id,
      imageName: row.name,
      deletedAt,
      storagePath: row.storage_path,
      thumbPath: row.thumb_path,
      localUri: null,
      localThumbUri: null,
      annotationId: annRow?.id ?? null,
    };
  }

  async restoreImage(params: {
    ownerId: string;
    snapshot: DeletedImageSnapshot;
  }): Promise<void> {
    const supabase = getSupabaseClient();
    const { imageId, annotationId } = params.snapshot;

    const { error } = await supabase
      .from('images')
      .update({ deleted_at: null })
      .eq('id', imageId)
      .eq('owner_id', params.ownerId);

    if (error) {
      throw new Error('Não foi possível desfazer a exclusão da imagem.');
    }

    if (annotationId) {
      await supabase
        .from('annotations')
        .update({ deleted_at: null })
        .eq('id', annotationId)
        .eq('owner_id', params.ownerId);
    }
  }

  async purgeDeletedImageBinaries(params: {
    ownerId: string;
    snapshot: DeletedImageSnapshot;
  }): Promise<void> {
    const supabase = getSupabaseClient();

    // Confirma que a imagem permanece excluída (o usuário não clicou em "Desfazer")
    const { data: current } = await supabase
      .from('images')
      .select('deleted_at')
      .eq('id', params.snapshot.imageId)
      .eq('owner_id', params.ownerId)
      .maybeSingle();

    if (!current || current.deleted_at === null) {
      return;
    }

    signedUrlCache.delete(params.snapshot.storagePath);
    signedUrlCache.delete(params.snapshot.thumbPath);

    await supabase.storage
      .from(IMAGES_BUCKET_ID)
      .remove([params.snapshot.storagePath, params.snapshot.thumbPath])
      .catch(() => undefined);
  }
}
