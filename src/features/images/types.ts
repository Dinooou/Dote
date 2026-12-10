/**
 * Tipos e contratos de domínio para Importação, Grade e Gestão de Imagens
 * (RF03, RF04, RF07, RF11, RNF01 e RNF03).
 */

export interface RawPickedImageAsset {
  uri: string;
  width?: number;
  height?: number;
  fileName?: string | null;
}

export interface ProcessedImageResult {
  /** URI temporária da imagem principal redimensionada (~2000 px, JPEG ~0.8) */
  mainUri: string;
  /** URI temporária da miniatura (~400 px, JPEG ~0.75) */
  thumbUri: string;
  /** Largura exata em pixels da imagem principal pós-processamento */
  width: number;
  /** Altura exata em pixels da imagem principal pós-processamento */
  height: number;
  /** Extensão padronizada após compressão */
  extension: 'jpg';
}

export interface ImageRecord {
  id: string;
  ownerId: string;
  folderId: string;
  name: string;
  storagePath: string;
  thumbPath: string;
  width: number;
  height: number;
  sizeBytes: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface ImageListItem extends ImageRecord {
  /**
   * Maior data entre `image.updatedAt` e `annotation.updatedAt` ativa (RF11).
   */
  effectiveUpdatedAt: string;
  /** URI local (`file://`) no Android ou URL assinada privada na Web para a miniatura (~400 px) */
  thumbnailUrl: string | null;
  /** URI local (`file://`) no Android ou URL assinada privada na Web para a imagem completa (~2000 px) */
  fullImageUrl: string | null;
}

export interface DeletedImageSnapshot {
  imageId: string;
  imageName: string;
  deletedAt: string;
  storagePath: string;
  thumbPath: string;
  localUri: string | null;
  localThumbUri: string | null;
  annotationId: string | null;
}

export interface ImageFolderTargetOption {
  id: string;
  name: string;
  pathLabel: string;
  depth: number;
  disabled: boolean;
  disabledReason: string | null;
}

export interface ImagesRepository {
  listByFolder(params: {
    ownerId: string;
    folderId: string;
  }): Promise<ImageListItem[]>;

  getImageById(params: {
    ownerId: string;
    imageId: string;
  }): Promise<ImageListItem | null>;

  listTargetFoldersForMove(params: {
    ownerId: string;
    currentFolderId: string;
  }): Promise<ImageFolderTargetOption[]>;

  importImage(params: {
    ownerId: string;
    folderId: string;
    name: string;
    processed: ProcessedImageResult;
  }): Promise<ImageListItem>;

  renameImage(params: {
    ownerId: string;
    imageId: string;
    newName: string;
  }): Promise<void>;

  moveImage(params: {
    ownerId: string;
    imageId: string;
    targetFolderId: string;
  }): Promise<void>;

  softDeleteImage(params: {
    ownerId: string;
    imageId: string;
  }): Promise<DeletedImageSnapshot>;

  restoreImage(params: {
    ownerId: string;
    snapshot: DeletedImageSnapshot;
  }): Promise<void>;

  /**
   * Executado APÓS expirar a janela do botão "Desfazer" sem reversão:
   * - Na Web: remove os objetos `storagePath` e `thumbPath` do bucket privado `images`;
   * - No Android: apaga os arquivos locais e enfileira `DELETE_STORAGE` na `sync_outbox`.
   */
  purgeDeletedImageBinaries(params: {
    ownerId: string;
    snapshot: DeletedImageSnapshot;
  }): Promise<void>;
}
