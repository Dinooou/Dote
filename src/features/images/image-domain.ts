import { format } from 'date-fns';
import { maxIsoTimestamp } from '@/features/folders/folder-tree';
import type { FolderRecord } from '@/features/folders/types';
import type { ImageFolderTargetOption } from '@/features/images/types';

export const MAX_MAIN_IMAGE_DIMENSION = 2000;
export const MAIN_IMAGE_COMPRESS_QUALITY = 0.8;

export const MAX_THUMB_IMAGE_DIMENSION = 400;
export const THUMB_IMAGE_COMPRESS_QUALITY = 0.75;

export const MAX_IMAGE_NAME_LENGTH = 200;

export type ResizeDimensionTarget = { width: number } | { height: number } | null;

export interface ImageNameValidation {
  isValid: boolean;
  normalizedName: string;
  errorMessage: string | null;
}

export function validateImageName(rawName: string): ImageNameValidation {
  const normalizedName = rawName.trim();

  if (normalizedName.length === 0) {
    return {
      isValid: false,
      normalizedName: '',
      errorMessage: 'Informe um nome para a imagem.',
    };
  }

  if (normalizedName.length > MAX_IMAGE_NAME_LENGTH) {
    return {
      isValid: false,
      normalizedName,
      errorMessage: `O nome da imagem deve ter no máximo ${MAX_IMAGE_NAME_LENGTH} caracteres.`,
    };
  }

  return {
    isValid: true,
    normalizedName,
    errorMessage: null,
  };
}

/**
 * Deriva um nome amigável inicial a partir do nome original do arquivo (sem extensão)
 * ou gera um nome padronizado baseado na data/hora da captura (ex.: câmera).
 */
export function deriveDefaultImageName(
  rawFileName: string | null | undefined,
  indexInBatch = 0,
  now: Date = new Date(),
): string {
  if (rawFileName && rawFileName.trim().length > 0) {
    const base = rawFileName
      .trim()
      .replace(/\.[^./\\]+$/, '')
      .trim();

    // Evita hashes temporários opacos muito comuns em caches temporários de câmera
    const looksOpaqueTempId =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        base,
      );

    if (base.length > 0 && !looksOpaqueTempId) {
      return base.slice(0, MAX_IMAGE_NAME_LENGTH);
    }
  }

  const stamp = format(now, "dd-MM 'às' HH'h'mm");
  const suffix = indexInBatch > 0 ? ` (${indexInBatch + 1})` : '';
  return `Anotação ${stamp}${suffix}`.slice(0, MAX_IMAGE_NAME_LENGTH);
}

/**
 * Calcula a ação de redimensionamento proporcional para o `expo-image-manipulator`:
 * - Nunca amplia (*upscale*) imagens menores ou iguais a `maxSide` (retorna `null`);
 * - Se largura >= altura (paisagem/quadrada), fixa `{ width: maxSide }`;
 * - Se altura > largura (retrato de caderno), fixa `{ height: maxSide }`;
 * - Se as dimensões originais não forem informadas (`<= 0`), usa `{ width: maxSide }` por segurança.
 */
export function computeResizeTarget(
  originalWidth: number | undefined,
  originalHeight: number | undefined,
  maxSide: number,
): ResizeDimensionTarget {
  if (
    !originalWidth ||
    !originalHeight ||
    originalWidth <= 0 ||
    originalHeight <= 0
  ) {
    return { width: maxSide };
  }

  const longestSide = Math.max(originalWidth, originalHeight);
  if (longestSide <= maxSide) {
    return null;
  }

  if (originalWidth >= originalHeight) {
    return { width: maxSide };
  }

  return { height: maxSide };
}

/**
 * Calcula a data de última alteração exibida para uma imagem (RF11):
 * considera a maior data entre a própria imagem e o desenho ativo associado a ela.
 */
export function computeEffectiveImageUpdatedAt(params: {
  imageUpdatedAt: string;
  annotationUpdatedAt?: string | null;
  annotationDeletedAt?: string | null;
}): string {
  if (
    params.annotationUpdatedAt &&
    (params.annotationDeletedAt === null ||
      params.annotationDeletedAt === undefined)
  ) {
    return maxIsoTimestamp(params.imageUpdatedAt, params.annotationUpdatedAt);
  }
  return params.imageUpdatedAt;
}

/**
 * Formata bytes para exibição humana compacta (ex.: `342 KB`, `1,2 MB`).
 */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 KB';
  }
  if (bytes < 1024) {
    return `${Math.round(bytes)} B`;
  }
  const kb = bytes / 1024;
  if (kb < 1024) {
    return `${Math.round(kb)} KB`;
  }
  const mb = kb / 1024;
  return `${mb.toFixed(1).replace('.', ',')} MB`;
}

/**
 * Constrói a lista hierárquica de pastas para o modal "Mover imagem",
 * desabilitando apenas a pasta em que a imagem já se encontra.
 */
export function buildImageMoveFolderOptions(
  folders: readonly FolderRecord[],
  currentFolderId: string,
): ImageFolderTargetOption[] {
  const activeFolders = folders.filter((f) => f.deletedAt === null);
  const childrenByParent = new Map<string | null, FolderRecord[]>();

  for (const folder of activeFolders) {
    const list = childrenByParent.get(folder.parentId);
    if (list) {
      list.push(folder);
    } else {
      childrenByParent.set(folder.parentId, [folder]);
    }
  }

  for (const list of childrenByParent.values()) {
    list.sort((a, b) =>
      a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }),
    );
  }

  const options: ImageFolderTargetOption[] = [];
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
      const isCurrent = child.id === currentFolderId;

      options.push({
        id: child.id,
        name: child.name,
        pathLabel,
        depth,
        disabled: isCurrent,
        disabledReason: isCurrent ? 'A imagem já está nesta pasta.' : null,
      });

      traverse(child.id, depth + 1, pathLabel);
    }
  };

  traverse(null, 0, '');
  return options;
}
