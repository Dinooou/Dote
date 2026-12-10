import type {
  FolderBreadcrumbItem,
  FolderListItem,
  FolderMoveCandidate,
  FolderRecord,
} from '@/features/folders/types';

export interface ImageTimestampRef {
  id: string;
  folderId: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface AnnotationTimestampRef {
  id: string;
  imageId: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface FolderNameValidation {
  isValid: boolean;
  normalizedName: string;
  errorMessage: string | null;
}

const MAX_FOLDER_NAME_LENGTH = 120;

export function validateFolderName(rawName: string): FolderNameValidation {
  const normalizedName = rawName.trim();

  if (normalizedName.length === 0) {
    return {
      isValid: false,
      normalizedName: '',
      errorMessage: 'Informe um nome para a pasta.',
    };
  }

  if (normalizedName.length > MAX_FOLDER_NAME_LENGTH) {
    return {
      isValid: false,
      normalizedName,
      errorMessage: `O nome da pasta deve ter no máximo ${MAX_FOLDER_NAME_LENGTH} caracteres.`,
    };
  }

  return {
    isValid: true,
    normalizedName,
    errorMessage: null,
  };
}

/**
 * Compara dois timestamps ISO 8601 (ou datas parseáveis) retornando o mais recente.
 */
export function maxIsoTimestamp(a: string, b: string): string {
  return Date.parse(b) > Date.parse(a) ? b : a;
}

/**
 * Coleta todos os IDs de subpastas descendentes (em qualquer profundidade) de `rootFolderId`
 * considerando apenas pastas ativas (`deletedAt === null`). Possui guarda contra grafos cíclicos.
 */
export function collectDescendantFolderIds(
  folders: readonly FolderRecord[],
  rootFolderId: string,
): Set<string> {
  const childrenByParent = new Map<string, string[]>();

  for (const folder of folders) {
    if (folder.deletedAt !== null || folder.parentId === null) {
      continue;
    }
    const list = childrenByParent.get(folder.parentId);
    if (list) {
      list.push(folder.id);
    } else {
      childrenByParent.set(folder.parentId, [folder.id]);
    }
  }

  const descendants = new Set<string>();
  const queue: string[] = [...(childrenByParent.get(rootFolderId) ?? [])];

  while (queue.length > 0) {
    const currentId = queue.shift()!;
    if (currentId === rootFolderId || descendants.has(currentId)) {
      continue;
    }
    descendants.add(currentId);
    const nextChildren = childrenByParent.get(currentId);
    if (nextChildren) {
      for (const childId of nextChildren) {
        if (!descendants.has(childId)) {
          queue.push(childId);
        }
      }
    }
  }

  return descendants;
}

/**
 * Verifica se `folderId` pode ser movida para `targetParentId` (`null` = raiz)
 * impedindo ciclos (mover para si mesma ou para qualquer descendente — RF02).
 */
export function canMoveFolderToTarget(
  folders: readonly FolderRecord[],
  folderId: string,
  targetParentId: string | null,
): { allowed: boolean; reason: string | null } {
  const activeById = new Map<string, FolderRecord>();
  for (const f of folders) {
    if (f.deletedAt === null) {
      activeById.set(f.id, f);
    }
  }

  const folder = activeById.get(folderId);
  if (!folder) {
    return {
      allowed: false,
      reason: 'A pasta selecionada não existe ou foi excluída.',
    };
  }

  if (targetParentId === folderId) {
    return {
      allowed: false,
      reason: 'Não é possível mover uma pasta para dentro dela mesma.',
    };
  }

  if (targetParentId !== null) {
    const targetFolder = activeById.get(targetParentId);
    if (!targetFolder) {
      return {
        allowed: false,
        reason: 'A pasta de destino não existe ou foi excluída.',
      };
    }

    const descendants = collectDescendantFolderIds(folders, folderId);
    if (descendants.has(targetParentId)) {
      return {
        allowed: false,
        reason:
          'Não é possível mover uma pasta para dentro de uma subpasta descendente.',
      };
    }
  }

  if (folder.parentId === targetParentId) {
    return {
      allowed: false,
      reason: 'A pasta já está neste local.',
    };
  }

  return { allowed: true, reason: null };
}

/**
 * Constrói a trilha de navegação (breadcrumbs) da raiz até `currentFolderId`.
 */
export function buildFolderBreadcrumbs(
  folders: readonly FolderRecord[],
  currentFolderId: string,
): FolderBreadcrumbItem[] {
  const activeById = new Map<string, FolderRecord>();
  for (const f of folders) {
    if (f.deletedAt === null) {
      activeById.set(f.id, f);
    }
  }

  const trail: FolderBreadcrumbItem[] = [];
  const visited = new Set<string>();
  let cursor = activeById.get(currentFolderId) ?? null;

  while (cursor && !visited.has(cursor.id)) {
    visited.add(cursor.id);
    trail.push({ id: cursor.id, name: cursor.name });
    cursor = cursor.parentId ? (activeById.get(cursor.parentId) ?? null) : null;
  }

  return trail.reverse();
}

/**
 * Calcula recursivamente, em tempo linear O(V + E), a data de última alteração efetiva
 * de cada pasta ativa (RF11): o máximo entre a própria pasta, todas as subpastas
 * descendentes, todas as imagens ativas dentro delas e todos os desenhos dessas imagens.
 */
export function computeEffectiveFolderTimestamps(params: {
  folders: readonly FolderRecord[];
  images?: readonly ImageTimestampRef[];
  annotations?: readonly AnnotationTimestampRef[];
}): Map<string, string> {
  const activeFolders = params.folders.filter((f) => f.deletedAt === null);
  const folderById = new Map<string, FolderRecord>();
  const childrenByParent = new Map<string, FolderRecord[]>();

  for (const folder of activeFolders) {
    folderById.set(folder.id, folder);
    if (folder.parentId !== null) {
      const list = childrenByParent.get(folder.parentId);
      if (list) {
        list.push(folder);
      } else {
        childrenByParent.set(folder.parentId, [folder]);
      }
    }
  }

  // Mapa imageId -> maior data da anotação ativa (se existir)
  const latestAnnotationByImageId = new Map<string, string>();
  for (const ann of params.annotations ?? []) {
    if (ann.deletedAt !== null) {
      continue;
    }
    const existing = latestAnnotationByImageId.get(ann.imageId);
    latestAnnotationByImageId.set(
      ann.imageId,
      existing ? maxIsoTimestamp(existing, ann.updatedAt) : ann.updatedAt,
    );
  }

  // Mapa folderId -> maior data entre imagens diretas ativas e seus respectivos desenhos
  const latestContentByFolderId = new Map<string, string>();
  for (const img of params.images ?? []) {
    if (img.deletedAt !== null) {
      continue;
    }
    const annTs = latestAnnotationByImageId.get(img.id);
    const imageEffectiveTs = annTs
      ? maxIsoTimestamp(img.updatedAt, annTs)
      : img.updatedAt;

    const currentFolderMax = latestContentByFolderId.get(img.folderId);
    latestContentByFolderId.set(
      img.folderId,
      currentFolderMax
        ? maxIsoTimestamp(currentFolderMax, imageEffectiveTs)
        : imageEffectiveTs,
    );
  }

  const memo = new Map<string, string>();
  const visiting = new Set<string>();

  const computeForFolder = (folder: FolderRecord): string => {
    const cached = memo.get(folder.id);
    if (cached !== undefined) {
      return cached;
    }

    if (visiting.has(folder.id)) {
      return folder.updatedAt;
    }
    visiting.add(folder.id);

    let latest = folder.updatedAt;

    const directContentTs = latestContentByFolderId.get(folder.id);
    if (directContentTs) {
      latest = maxIsoTimestamp(latest, directContentTs);
    }

    const children = childrenByParent.get(folder.id) ?? [];
    for (const child of children) {
      const childLatest = computeForFolder(child);
      latest = maxIsoTimestamp(latest, childLatest);
    }

    visiting.delete(folder.id);
    memo.set(folder.id, latest);
    return latest;
  };

  for (const folder of activeFolders) {
    if (folderById.has(folder.id)) {
      computeForFolder(folder);
    }
  }

  return memo;
}

/**
 * Monta itens enriquecidos (`FolderListItem`) ordenados alfabeticamente (pt-BR)
 * para as pastas filhas diretas de `parentId`.
 */
export function buildFolderListItems(params: {
  folders: readonly FolderRecord[];
  parentId: string | null;
  images?: readonly ImageTimestampRef[];
  annotations?: readonly AnnotationTimestampRef[];
}): FolderListItem[] {
  const effectiveMap = computeEffectiveFolderTimestamps(params);
  const directChildCounts = new Map<string, number>();

  for (const folder of params.folders) {
    if (folder.deletedAt !== null || folder.parentId === null) {
      continue;
    }
    directChildCounts.set(
      folder.parentId,
      (directChildCounts.get(folder.parentId) ?? 0) + 1,
    );
  }

  return params.folders
    .filter((f) => f.deletedAt === null && f.parentId === params.parentId)
    .map((folder) => ({
      ...folder,
      effectiveUpdatedAt: effectiveMap.get(folder.id) ?? folder.updatedAt,
      directSubfolderCount: directChildCounts.get(folder.id) ?? 0,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }));
}

/**
 * Monta a árvore achatada de destinos para o modal "Mover pasta", marcando
 * destinos proibidos (local atual, própria pasta ou descendentes) com o motivo.
 */
export function buildMoveCandidates(
  folders: readonly FolderRecord[],
  movingFolderId: string,
): FolderMoveCandidate[] {
  const activeFolders = folders.filter((f) => f.deletedAt === null);
  const childrenByParent = new Map<string | null, FolderRecord[]>();

  for (const folder of activeFolders) {
    const key = folder.parentId;
    const list = childrenByParent.get(key);
    if (list) {
      list.push(folder);
    } else {
      childrenByParent.set(key, [folder]);
    }
  }

  for (const list of childrenByParent.values()) {
    list.sort((a, b) =>
      a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }),
    );
  }

  const rootCheck = canMoveFolderToTarget(activeFolders, movingFolderId, null);
  const candidates: FolderMoveCandidate[] = [
    {
      id: null,
      name: 'Início (Raiz)',
      pathLabel: 'Início (pasta raiz)',
      depth: 0,
      disabled: !rootCheck.allowed,
      disabledReason: rootCheck.reason,
    },
  ];

  const visited = new Set<string>();
  const traverse = (
    parentId: string | null,
    depth: number,
    prefix: string,
  ) => {
    const children = childrenByParent.get(parentId) ?? [];
    for (const child of children) {
      if (visited.has(child.id)) {
        continue;
      }
      visited.add(child.id);
      const pathLabel = prefix ? `${prefix} / ${child.name}` : child.name;
      const check = canMoveFolderToTarget(
        activeFolders,
        movingFolderId,
        child.id,
      );
      candidates.push({
        id: child.id,
        name: child.name,
        pathLabel,
        depth,
        disabled: !check.allowed,
        disabledReason: check.reason,
      });
      traverse(child.id, depth + 1, pathLabel);
    }
  };

  traverse(null, 1, '');
  return candidates;
}
