/**
 * Utilitários de construção e validação de caminhos do bucket privado `images`.
 *
 * Mantém conformidade estrita com:
 * - Políticas RLS de `storage.objects`: primeiro segmento deve ser `auth.uid()`;
 * - Trigger `check_image_integrity` no Postgres: prefixo `{owner_id}/`;
 * - Convenção do projeto: `{owner_id}/{image_id}.{ext}` e `{owner_id}/{image_id}_thumb.{ext}`.
 */

export const IMAGES_BUCKET_ID = 'images' as const;

export type AllowedImageExtension = 'jpg' | 'jpeg' | 'png' | 'webp';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ALLOWED_EXTENSIONS = new Set<AllowedImageExtension>([
  'jpg',
  'jpeg',
  'png',
  'webp',
]);

export interface ImageStoragePaths {
  storagePath: string;
  thumbPath: string;
}

export function isUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

/**
 * Gera os caminhos padronizados da imagem principal e da miniatura no bucket `images`.
 */
export function buildImageStoragePaths(params: {
  ownerId: string;
  imageId: string;
  extension: AllowedImageExtension;
}): ImageStoragePaths {
  const ownerId = params.ownerId.trim().toLowerCase();
  const imageId = params.imageId.trim().toLowerCase();
  const extension = params.extension.toLowerCase() as AllowedImageExtension;

  if (!isUuid(ownerId)) {
    throw new Error('ownerId inválido ao construir caminho do Storage (esperado UUID).');
  }
  if (!isUuid(imageId)) {
    throw new Error('imageId inválido ao construir caminho do Storage (esperado UUID).');
  }
  if (!ALLOWED_EXTENSIONS.has(extension)) {
    throw new Error(`Extensão de imagem não suportada: ${String(params.extension)}.`);
  }

  return {
    storagePath: `${ownerId}/${imageId}.${extension}`,
    thumbPath: `${ownerId}/${imageId}_thumb.${extension}`,
  };
}

/**
 * Verifica se um caminho de objeto no Storage pertence exatamente à pasta raiz do `ownerId`
 * e não contém travessia de diretório (`..`) nem subpastas extras.
 */
export function isOwnedStoragePath(path: string, ownerId: string): boolean {
  const normalizedOwner = ownerId.trim().toLowerCase();
  if (!isUuid(normalizedOwner)) {
    return false;
  }

  if (path.includes('..') || path.startsWith('/') || path.endsWith('/')) {
    return false;
  }

  const segments = path.split('/');
  if (segments.length !== 2) {
    return false;
  }

  const [folderSegment, fileSegment] = segments;
  return (
    folderSegment?.toLowerCase() === normalizedOwner &&
    Boolean(fileSegment && fileSegment.trim().length > 0)
  );
}
