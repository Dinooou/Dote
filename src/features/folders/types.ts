/**
 * Tipos e contratos de domínio da funcionalidade de Pastas e Subpastas (RF02, RF11).
 */

export interface FolderRecord {
  id: string;
  ownerId: string;
  parentId: string | null;
  name: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface FolderListItem extends FolderRecord {
  /**
   * Data mais recente (ISO 8601) entre a própria pasta e TODO o conteúdo ativo
   * dentro dela: subpastas em qualquer nível, imagens e anotações (RF11).
   */
  effectiveUpdatedAt: string;
  /** Quantidade de subpastas diretas ativas */
  directSubfolderCount: number;
}

export interface FolderBreadcrumbItem {
  id: string;
  name: string;
}

/**
 * Snapshot retornado ao excluir logicamente uma pasta para permitir reversão
 * instantânea caso o usuário toque em "Desfazer" no snackbar (ADR 0004).
 */
export interface DeletedSubtreeSnapshot {
  rootFolderId: string;
  rootFolderName: string;
  deletedAt: string;
  folderIds: string[];
  imageIds: string[];
  annotationIds: string[];
}

export interface FolderMoveCandidate {
  id: string | null; // null representa a Raiz ("Início")
  name: string;
  pathLabel: string;
  depth: number;
  disabled: boolean;
  disabledReason: string | null;
}

export interface FoldersRepository {
  /**
   * Lista as pastas filhas diretas de `parentId` (`null` = raiz) pertencentes a `ownerId`,
   * já enriquecidas com `effectiveUpdatedAt` recursivo e ordenadas por nome.
   */
  listChildren(params: {
    ownerId: string;
    parentId: string | null;
  }): Promise<FolderListItem[]>;

  /**
   * Busca uma pasta ativa específica e sua trilha de ancestrais (breadcrumbs).
   */
  getFolderContext(params: {
    ownerId: string;
    folderId: string;
  }): Promise<{
    folder: FolderListItem | null;
    breadcrumbs: FolderBreadcrumbItem[];
  }>;

  /**
   * Lista todas as opções de destino para mover `movingFolderId`, marcando a própria
   * pasta e suas descendentes como desabilitadas para impedir ciclos (RF02).
   */
  listMoveCandidates(params: {
    ownerId: string;
    movingFolderId: string;
  }): Promise<FolderMoveCandidate[]>;

  createFolder(params: {
    ownerId: string;
    parentId: string | null;
    name: string;
  }): Promise<FolderRecord>;

  renameFolder(params: {
    ownerId: string;
    folderId: string;
    newName: string;
  }): Promise<void>;

  moveFolder(params: {
    ownerId: string;
    folderId: string;
    targetParentId: string | null;
  }): Promise<void>;

  /**
   * Exclui logicamente (`deleted_at`) a pasta e toda a sua subárvore ativa
   * (subpastas, imagens e anotações), retornando o snapshot para o botão "Desfazer".
   */
  softDeleteFolderSubtree(params: {
    ownerId: string;
    folderId: string;
  }): Promise<DeletedSubtreeSnapshot>;

  /**
   * Restaura exatamente os registros afetados por um `softDeleteFolderSubtree` recente.
   */
  restoreFolderSubtree(params: {
    ownerId: string;
    snapshot: DeletedSubtreeSnapshot;
  }): Promise<void>;

  /**
   * Executado após expirar a janela do botão "Desfazer" sem reversão para remover
   * os binários de imagens pertencentes às pastas excluídas.
   */
  purgeDeletedSubtreeBinaries(params: {
    ownerId: string;
    snapshot: DeletedSubtreeSnapshot;
  }): Promise<void>;
}
