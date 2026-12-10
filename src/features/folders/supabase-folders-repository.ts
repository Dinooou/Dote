import { getSupabaseClient } from '@/core/supabase/client';
import type { FolderRow } from '@/core/supabase/database.types';
import { IMAGES_BUCKET_ID } from '@/core/supabase/storage-paths';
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

function mapDbFolder(row: FolderRow): FolderRecord {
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

export class SupabaseFoldersRepository implements FoldersRepository {
  private async loadWorkspaceGraph(ownerId: string): Promise<{
    folders: FolderRecord[];
    images: ImageTimestampRef[];
    annotations: AnnotationTimestampRef[];
  }> {
    const supabase = getSupabaseClient();

    const [foldersRes, imagesRes, annotationsRes] = await Promise.all([
      supabase
        .from('folders')
        .select('*')
        .eq('owner_id', ownerId)
        .is('deleted_at', null),
      supabase
        .from('images')
        .select('id, folder_id, updated_at, deleted_at')
        .eq('owner_id', ownerId)
        .is('deleted_at', null),
      supabase
        .from('annotations')
        .select('id, image_id, updated_at, deleted_at')
        .eq('owner_id', ownerId)
        .is('deleted_at', null),
    ]);

    if (foldersRes.error) {
      throw new Error('Não foi possível carregar suas pastas no momento.');
    }
    if (imagesRes.error) {
      throw new Error('Não foi possível carregar os metadados das imagens.');
    }
    if (annotationsRes.error) {
      throw new Error('Não foi possível carregar os metadados dos desenhos.');
    }

    return {
      folders: (foldersRes.data ?? []).map(mapDbFolder),
      images: (imagesRes.data ?? []).map((r) => ({
        id: r.id,
        folderId: r.folder_id,
        updatedAt: r.updated_at,
        deletedAt: r.deleted_at,
      })),
      annotations: (annotationsRes.data ?? []).map((r) => ({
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

    const supabase = getSupabaseClient();
    const id = generateUuid();

    const { data, error } = await supabase
      .from('folders')
      .insert({
        id,
        owner_id: params.ownerId,
        parent_id: params.parentId,
        name: validation.normalizedName,
      })
      .select('*')
      .single();

    if (error || !data) {
      throw new Error('Não foi possível criar a pasta. Verifique sua conexão.');
    }

    return mapDbFolder(data);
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

    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('folders')
      .update({ name: validation.normalizedName })
      .eq('id', params.folderId)
      .eq('owner_id', params.ownerId)
      .is('deleted_at', null);

    if (error) {
      throw new Error('Não foi possível renomear a pasta.');
    }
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

    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('folders')
      .update({ parent_id: params.targetParentId })
      .eq('id', params.folderId)
      .eq('owner_id', params.ownerId)
      .is('deleted_at', null);

    if (error) {
      throw new Error(
        error.message.includes('Ciclo')
          ? error.message
          : 'Não foi possível mover a pasta.',
      );
    }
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

    const imageIds = graph.images
      .filter((img) => folderIdSet.has(img.folderId))
      .map((img) => img.id);
    const imageIdSet = new Set(imageIds);

    const annotationIds = graph.annotations
      .filter((ann) => imageIdSet.has(ann.imageId))
      .map((ann) => ann.id);

    const deletedAt = new Date().toISOString();
    const supabase = getSupabaseClient();

    const { error: foldersErr } = await supabase
      .from('folders')
      .update({ deleted_at: deletedAt })
      .in('id', folderIds)
      .eq('owner_id', params.ownerId);

    if (foldersErr) {
      throw new Error('Não foi possível excluir a pasta.');
    }

    if (imageIds.length > 0) {
      const { error: imgErr } = await supabase
        .from('images')
        .update({ deleted_at: deletedAt })
        .in('id', imageIds)
        .eq('owner_id', params.ownerId);
      if (imgErr) {
        throw new Error('Não foi possível excluir as imagens da pasta.');
      }
    }

    if (annotationIds.length > 0) {
      const { error: annErr } = await supabase
        .from('annotations')
        .update({ deleted_at: deletedAt })
        .in('id', annotationIds)
        .eq('owner_id', params.ownerId);
      if (annErr) {
        throw new Error('Não foi possível excluir os desenhos da pasta.');
      }
    }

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
    const supabase = getSupabaseClient();
    const { folderIds, imageIds, annotationIds } = params.snapshot;

    if (folderIds.length > 0) {
      const { error } = await supabase
        .from('folders')
        .update({ deleted_at: null })
        .in('id', folderIds)
        .eq('owner_id', params.ownerId);

      if (error) {
        throw new Error('Não foi possível desfazer a exclusão da pasta.');
      }
    }

    if (imageIds.length > 0) {
      await supabase
        .from('images')
        .update({ deleted_at: null })
        .in('id', imageIds)
        .eq('owner_id', params.ownerId);
    }

    if (annotationIds.length > 0) {
      await supabase
        .from('annotations')
        .update({ deleted_at: null })
        .in('id', annotationIds)
        .eq('owner_id', params.ownerId);
    }
  }

  async purgeDeletedSubtreeBinaries(params: {
    ownerId: string;
    snapshot: DeletedSubtreeSnapshot;
  }): Promise<void> {
    if (params.snapshot.imageIds.length === 0) {
      return;
    }

    const supabase = getSupabaseClient();
    const { data } = await supabase
      .from('images')
      .select('storage_path, thumb_path, deleted_at')
      .in('id', params.snapshot.imageIds)
      .eq('owner_id', params.ownerId);

    const pathsToRemove: string[] = [];
    for (const row of data ?? []) {
      if (row.deleted_at !== null) {
        pathsToRemove.push(row.storage_path, row.thumb_path);
      }
    }

    if (pathsToRemove.length > 0) {
      await supabase.storage
        .from(IMAGES_BUCKET_ID)
        .remove(pathsToRemove)
        .catch(() => undefined);
    }
  }
}
