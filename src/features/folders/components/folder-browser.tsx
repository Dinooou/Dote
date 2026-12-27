import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect, useNavigation, useRouter } from 'expo-router';
import { useAuth } from '@/features/auth/auth-context';
import { FolderActionsModal } from '@/features/folders/components/folder-actions-modal';
import { FolderNameModal } from '@/features/folders/components/folder-name-modal';
import { MoveFolderModal } from '@/features/folders/components/move-folder-modal';
import { getFoldersRepository } from '@/features/folders/repository';
import type {
  DeletedSubtreeSnapshot,
  FolderBreadcrumbItem,
  FolderListItem,
  FolderMoveCandidate,
} from '@/features/folders/types';
import { ImageActionsModal } from '@/features/images/components/image-actions-modal';
import { ImageNameModal } from '@/features/images/components/image-name-modal';
import { ImageThumbnailCard } from '@/features/images/components/image-thumbnail-card';
import { MoveImageModal } from '@/features/images/components/move-image-modal';
import { deriveDefaultImageName } from '@/features/images/image-domain';
import { processPickedImage } from '@/features/images/image-processor';
import { getImagesRepository } from '@/features/images/repository';
import type {
  DeletedImageSnapshot,
  ImageFolderTargetOption,
  ImageListItem,
} from '@/features/images/types';
import { SettingsPopover } from '@/features/settings/components/settings-popover';
import { usePreferences } from '@/features/settings/preferences-context';
import { SyncStatusBadge } from '@/features/sync/components/sync-status-badge';
import { useSync } from '@/features/sync/sync-context';
import { PrimaryButton } from '@/shared/ui/primary-button';
import { UndoSnackbar } from '@/shared/ui/undo-snackbar';
import { formatLastModifiedLabel } from '@/shared/utils/relative-time';
import { useNowTicker } from '@/shared/utils/use-now-ticker';

export interface FolderBrowserProps {
  parentId: string | null;
}

type PendingUndoState =
  | { kind: 'folder'; snapshot: DeletedSubtreeSnapshot }
  | { kind: 'image'; snapshot: DeletedImageSnapshot };

export function FolderBrowser({ parentId }: FolderBrowserProps) {
  const router = useRouter();
  const navigation = useNavigation();
  const { width: windowWidth } = useWindowDimensions();
  const { user, displayName, signOut } = useAuth();
  const { colors } = usePreferences();
  const { subscribeToRemoteUpdates } = useSync();
  const now = useNowTicker(30_000);

  const foldersRepository = useMemo(() => getFoldersRepository(), []);
  const imagesRepository = useMemo(() => getImagesRepository(), []);

  const gridColumns = windowWidth >= 640 ? 3 : 2;

  const [currentFolder, setCurrentFolder] = useState<FolderListItem | null>(
    null,
  );
  const [breadcrumbs, setBreadcrumbs] = useState<FolderBreadcrumbItem[]>([]);
  const [subfolders, setSubfolders] = useState<FolderListItem[]>([]);
  const [images, setImages] = useState<ImageListItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [missingFolder, setMissingFolder] = useState(false);

  // Estado de progresso de importação em lote
  const [importProgress, setImportProgress] = useState<{
    current: number;
    total: number;
  } | null>(null);

  // Modais de pastas
  const [isCreateFolderOpen, setIsCreateFolderOpen] = useState(false);
  const [folderActionsTarget, setFolderActionsTarget] =
    useState<FolderListItem | null>(null);
  const [renameFolderTarget, setRenameFolderTarget] =
    useState<FolderListItem | null>(null);
  const [moveFolderTarget, setMoveFolderTarget] =
    useState<FolderListItem | null>(null);
  const [moveFolderCandidates, setMoveFolderCandidates] = useState<
    FolderMoveCandidate[]
  >([]);
  const [isLoadingFolderCandidates, setIsLoadingFolderCandidates] =
    useState(false);

  // Modais de imagens
  const [imageActionsTarget, setImageActionsTarget] =
    useState<ImageListItem | null>(null);
  const [renameImageTarget, setRenameImageTarget] =
    useState<ImageListItem | null>(null);
  const [moveImageTarget, setMoveImageTarget] =
    useState<ImageListItem | null>(null);
  const [moveImageOptions, setMoveImageOptions] = useState<
    ImageFolderTargetOption[]
  >([]);
  const [isLoadingImageMoveOptions, setIsLoadingImageMoveOptions] =
    useState(false);

  // Estado unificado do snackbar de "Desfazer" (pastas ou imagens)
  const [pendingUndo, setPendingUndo] = useState<PendingUndoState | null>(null);
  const pendingUndoRef = useRef<PendingUndoState | null>(null);
  const [isUndoing, setIsUndoing] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);

  const ownerId = user?.id ?? null;

  const commitPendingPurge = useCallback(
    async (item: PendingUndoState | null) => {
      if (!item || !ownerId) {
        return;
      }
      if (item.kind === 'image') {
        await imagesRepository
          .purgeDeletedImageBinaries({
            ownerId,
            snapshot: item.snapshot,
          })
          .catch(() => undefined);
      } else {
        await foldersRepository
          .purgeDeletedSubtreeBinaries({
            ownerId,
            snapshot: item.snapshot,
          })
          .catch(() => undefined);
      }
    },
    [foldersRepository, imagesRepository, ownerId],
  );

  const replacePendingUndo = useCallback(
    async (next: PendingUndoState | null) => {
      const previous = pendingUndoRef.current;
      pendingUndoRef.current = next;
      setPendingUndo(next);
      if (previous && previous !== next) {
        await commitPendingPurge(previous);
      }
    },
    [commitPendingPurge],
  );

  // Ao desmontar a tela com uma exclusão não desfeita, consolida a limpeza dos binários
  useEffect(() => {
    return () => {
      const pending = pendingUndoRef.current;
      if (pending) {
        pendingUndoRef.current = null;
        void commitPendingPurge(pending);
      }
    };
  }, [commitPendingPurge]);

  const loadData = useCallback(
    async (mode: 'initial' | 'refresh' | 'silent' = 'silent') => {
      if (!ownerId) {
        return;
      }

      if (mode === 'initial') {
        setIsLoading(true);
      } else if (mode === 'refresh') {
        setIsRefreshing(true);
      }
      setErrorMessage(null);

      try {
        if (parentId !== null) {
          const ctx = await foldersRepository.getFolderContext({
            ownerId,
            folderId: parentId,
          });

          if (!ctx.folder) {
            setMissingFolder(true);
            setCurrentFolder(null);
            setBreadcrumbs([]);
            setSubfolders([]);
            setImages([]);
            return;
          }

          setMissingFolder(false);
          setCurrentFolder(ctx.folder);
          setBreadcrumbs(ctx.breadcrumbs);
          navigation.setOptions({ title: ctx.folder.name });

          const [childFolders, folderImages] = await Promise.all([
            foldersRepository.listChildren({ ownerId, parentId }),
            imagesRepository.listByFolder({ ownerId, folderId: parentId }),
          ]);

          setSubfolders(childFolders);
          setImages(folderImages);
        } else {
          setMissingFolder(false);
          setCurrentFolder(null);
          setBreadcrumbs([]);
          setImages([]);

          const rootFolders = await foldersRepository.listChildren({
            ownerId,
            parentId: null,
          });
          setSubfolders(rootFolders);
        }
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Não foi possível carregar o conteúdo desta pasta.',
        );
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [foldersRepository, imagesRepository, navigation, ownerId, parentId],
  );

  useFocusEffect(
    useCallback(() => {
      const hasData = subfolders.length > 0 || images.length > 0;
      void loadData(hasData ? 'silent' : 'initial');
    }, [images.length, loadData, subfolders.length]),
  );

  // Ao receber novidades do PULL remoto em segundo plano, recarrega silenciosamente a tela
  useEffect(() => {
    return subscribeToRemoteUpdates(() => {
      void loadData('silent');
    });
  }, [loadData, subscribeToRemoteUpdates]);

  // ---------------------------------------------------------------------------
  // Importação de Imagens (Galeria / Seletor Web e Câmera — RF03 e RNF03)
  // ---------------------------------------------------------------------------

  const ingestPickedAssets = async (
    assets: ImagePicker.ImagePickerAsset[],
  ) => {
    if (!ownerId || !parentId || assets.length === 0) {
      return;
    }

    setErrorMessage(null);
    const batchStart = new Date();
    setImportProgress({ current: 1, total: assets.length });

    try {
      for (let i = 0; i < assets.length; i += 1) {
        const asset = assets[i];
        if (!asset) {
          continue;
        }
        setImportProgress({ current: i + 1, total: assets.length });

        const processed = await processPickedImage({
          uri: asset.uri,
          width: asset.width,
          height: asset.height,
          fileName: asset.fileName,
        });

        const defaultName = deriveDefaultImageName(
          asset.fileName,
          i,
          batchStart,
        );

        await imagesRepository.importImage({
          ownerId,
          folderId: parentId,
          name: defaultName,
          processed,
        });
      }

      await loadData('silent');
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Ocorreu um erro ao processar ou importar uma das imagens.',
      );
      await loadData('silent');
    } finally {
      setImportProgress(null);
    }
  };

  const handlePickFromLibrary = async () => {
    if (!parentId || importProgress !== null) {
      return;
    }
    setErrorMessage(null);

    try {
      if (Platform.OS !== 'web') {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          setErrorMessage(
            'Permissão à galeria negada. Habilite o acesso às fotos nas configurações do Android.',
          );
          return;
        }
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        quality: 1,
      });

      if (!result.canceled && result.assets.length > 0) {
        await ingestPickedAssets(result.assets);
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Não foi possível abrir o seletor de imagens.',
      );
    }
  };

  const handleCaptureFromCamera = async () => {
    if (!parentId || importProgress !== null || Platform.OS === 'web') {
      return;
    }
    setErrorMessage(null);

    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        setErrorMessage(
          'Permissão à câmera negada. Habilite a câmera nas configurações do Android para fotografar o caderno.',
        );
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 1,
      });

      if (!result.canceled && result.assets.length > 0) {
        await ingestPickedAssets(result.assets);
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Não foi possível abrir a câmera do aparelho.',
      );
    }
  };

  // ---------------------------------------------------------------------------
  // Ações de Pastas e Imagens + Exclusão com "Desfazer"
  // ---------------------------------------------------------------------------

  const handleOpenMoveFolderModal = async (folder: FolderListItem) => {
    if (!ownerId) {
      return;
    }
    setMoveFolderTarget(folder);
    setIsLoadingFolderCandidates(true);
    try {
      const list = await foldersRepository.listMoveCandidates({
        ownerId,
        movingFolderId: folder.id,
      });
      setMoveFolderCandidates(list);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Não foi possível carregar os destinos.',
      );
      setMoveFolderTarget(null);
    } finally {
      setIsLoadingFolderCandidates(false);
    }
  };

  const handleOpenMoveImageModal = async (image: ImageListItem) => {
    if (!ownerId) {
      return;
    }
    setMoveImageTarget(image);
    setIsLoadingImageMoveOptions(true);
    try {
      const opts = await imagesRepository.listTargetFoldersForMove({
        ownerId,
        currentFolderId: image.folderId,
      });
      setMoveImageOptions(opts);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Não foi possível carregar as pastas de destino.',
      );
      setMoveImageTarget(null);
    } finally {
      setIsLoadingImageMoveOptions(false);
    }
  };

  const handleDeleteFolder = async (folder: FolderListItem) => {
    if (!ownerId) {
      return;
    }
    setErrorMessage(null);
    try {
      const deletingCurrentOpenFolder = folder.id === parentId;
      const targetParentAfterDelete = folder.parentId;

      const snapshot = await foldersRepository.softDeleteFolderSubtree({
        ownerId,
        folderId: folder.id,
      });

      if (deletingCurrentOpenFolder) {
        await commitPendingPurge({ kind: 'folder', snapshot });
        if (targetParentAfterDelete) {
          router.replace({
            pathname: '/folder/[folderId]',
            params: { folderId: targetParentAfterDelete },
          });
        } else {
          router.replace('/');
        }
        return;
      }

      await replacePendingUndo({ kind: 'folder', snapshot });
      await loadData('silent');
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Não foi possível excluir a pasta.',
      );
    }
  };

  const handleDeleteImage = async (image: ImageListItem) => {
    if (!ownerId) {
      return;
    }
    setErrorMessage(null);
    try {
      const snapshot = await imagesRepository.softDeleteImage({
        ownerId,
        imageId: image.id,
      });
      await replacePendingUndo({ kind: 'image', snapshot });
      await loadData('silent');
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Não foi possível excluir a imagem.',
      );
    }
  };

  const handleUndoDelete = async () => {
    const activeUndo = pendingUndoRef.current;
    if (!ownerId || !activeUndo || isUndoing) {
      return;
    }

    setIsUndoing(true);
    setErrorMessage(null);
    try {
      if (activeUndo.kind === 'folder') {
        await foldersRepository.restoreFolderSubtree({
          ownerId,
          snapshot: activeUndo.snapshot,
        });
      } else {
        await imagesRepository.restoreImage({
          ownerId,
          snapshot: activeUndo.snapshot,
        });
      }
      pendingUndoRef.current = null;
      setPendingUndo(null);
      await loadData('silent');
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Não foi possível desfazer a exclusão.',
      );
    } finally {
      setIsUndoing(false);
    }
  };

  const handleDismissUndo = async () => {
    const expired = pendingUndoRef.current;
    pendingUndoRef.current = null;
    setPendingUndo(null);
    await commitPendingPurge(expired);
  };

  const handleSignOut = async () => {
    if (isSigningOut) {
      return;
    }
    setIsSigningOut(true);
    try {
      await signOut();
    } finally {
      setIsSigningOut(false);
    }
  };

  if (missingFolder) {
    return (
      <View
        style={[styles.centeredState, { backgroundColor: colors.bgScreen }]}
      >
        <Ionicons
          name="alert-circle-outline"
          size={44}
          color={colors.textMuted}
        />
        <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
          Pasta não encontrada
        </Text>
        <Text style={[styles.emptyBody, { color: colors.textMuted }]}>
          Esta pasta pode ter sido excluída ou movida.
        </Text>
        <PrimaryButton
          title="Voltar ao início"
          onPress={() => {
            router.replace('/');
          }}
        />
      </View>
    );
  }

  const renderFolderCard = (item: FolderListItem) => (
    <View
      key={item.id}
      style={[
        styles.folderCard,
        {
          backgroundColor: colors.bgSurface,
          borderColor: colors.border,
        },
      ]}
    >
      {/* Área principal clicável separada do botão de opções para nunca aninhar <button> na Web */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Pasta ${item.name}. ${formatLastModifiedLabel(item.effectiveUpdatedAt, now)}`}
        accessibilityHint="Toque para abrir a pasta. Toque longo para ver data exata e opções."
        delayLongPress={380}
        onPress={() => {
          router.push({
            pathname: '/folder/[folderId]',
            params: { folderId: item.id },
          });
        }}
        onLongPress={() => {
          setFolderActionsTarget(item);
        }}
        style={({ pressed }) => [
          styles.folderMainTrigger,
          pressed ? { backgroundColor: colors.bgSubtle } : null,
        ]}
      >
        <View
          style={[
            styles.folderIconWrap,
            { backgroundColor: colors.accentSoft },
          ]}
        >
          <Ionicons name="folder" size={26} color={colors.accentText} />
        </View>

        <View style={styles.folderInfo}>
          <View style={styles.folderTitleRow}>
            <Text
              numberOfLines={1}
              style={[styles.folderName, { color: colors.textPrimary }]}
            >
              {item.name}
            </Text>
            {item.directSubfolderCount > 0 ? (
              <View
                style={[
                  styles.countBadge,
                  { backgroundColor: colors.bgSubtle },
                ]}
              >
                <Text
                  style={[
                    styles.countBadgeText,
                    { color: colors.textSecondary },
                  ]}
                >
                  {item.directSubfolderCount}
                </Text>
              </View>
            ) : null}
          </View>
          <Text
            numberOfLines={1}
            style={[styles.folderUpdatedText, { color: colors.textMuted }]}
          >
            {formatLastModifiedLabel(item.effectiveUpdatedAt, now)}
          </Text>
        </View>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Opções e data exata da pasta ${item.name}`}
        hitSlop={8}
        onPress={() => {
          setFolderActionsTarget(item);
        }}
        style={({ pressed }) => [
          styles.moreButton,
          pressed ? { backgroundColor: colors.bgSubtle } : null,
        ]}
      >
        <Ionicons
          name="ellipsis-vertical"
          size={20}
          color={colors.textSecondary}
        />
      </Pressable>
    </View>
  );

  const undoMessage =
    pendingUndo?.kind === 'folder'
      ? `Pasta "${pendingUndo.snapshot.rootFolderName}" excluída.`
      : pendingUndo?.kind === 'image'
        ? `Imagem "${pendingUndo.snapshot.imageName}" excluída.`
        : '';

  return (
    <View style={[styles.screen, { backgroundColor: colors.bgScreen }]}>
      <View style={styles.contentColumn}>
        {/* Topo: Saudação na raiz OU trilha de Breadcrumbs dentro de uma pasta */}
        {parentId === null ? (
          <View style={styles.topUserBar}>
            <View style={styles.userTexts}>
              <Text
                numberOfLines={1}
                style={[styles.greetingText, { color: colors.textPrimary }]}
              >
                Olá, {displayName}
              </Text>
              <Text style={[styles.helperHint, { color: colors.textMuted }]}>
                Abra uma pasta para importar imagens · Toque longo para detalhes
              </Text>
            </View>
            <View style={styles.topUserActions}>
              <SyncStatusBadge />

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Abrir Configurações"
                onPress={() => {
                  setIsSettingsOpen((prev) => !prev);
                }}
                style={({ pressed }) => [
                  styles.settingsIconButton,
                  {
                    backgroundColor: pressed
                      ? colors.bgSubtle
                      : colors.bgSurface,
                    borderColor: colors.borderStrong,
                  },
                ]}
              >
                <Ionicons
                  name="settings-outline"
                  size={21}
                  color={colors.textSecondary}
                />
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Sair da conta"
                disabled={isSigningOut}
                onPress={() => {
                  void handleSignOut();
                }}
                style={({ pressed }) => [
                  styles.signOutButton,
                  {
                    backgroundColor: pressed
                      ? colors.bgSubtle
                      : colors.bgSurface,
                    borderColor: colors.borderStrong,
                  },
                ]}
              >
                <Ionicons
                  name="log-out-outline"
                  size={20}
                  color={colors.textSecondary}
                />
                <Text
                  style={[styles.signOutText, { color: colors.textSecondary }]}
                >
                  Sair
                </Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <View style={styles.breadcrumbBar}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.breadcrumbScroll}
            >
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  router.navigate('/');
                }}
                style={[
                  styles.breadcrumbChip,
                  { backgroundColor: colors.accentSoft },
                ]}
              >
                <Ionicons
                  name="home-outline"
                  size={16}
                  color={colors.accentText}
                />
                <Text
                  style={[
                    styles.breadcrumbLinkText,
                    { color: colors.accentText },
                  ]}
                >
                  Início
                </Text>
              </Pressable>

              {breadcrumbs.map((crumb, index) => {
                const isLast = index === breadcrumbs.length - 1;
                return (
                  <View key={crumb.id} style={styles.breadcrumbSegment}>
                    <Ionicons
                      name="chevron-forward"
                      size={15}
                      color={colors.textMuted}
                    />
                    {isLast ? (
                      <View
                        style={[
                          styles.breadcrumbChipCurrent,
                          { backgroundColor: colors.bgSubtle },
                        ]}
                      >
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.breadcrumbCurrentText,
                            { color: colors.textPrimary },
                          ]}
                        >
                          {crumb.name}
                        </Text>
                      </View>
                    ) : (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => {
                          router.navigate({
                            pathname: '/folder/[folderId]',
                            params: { folderId: crumb.id },
                          });
                        }}
                        style={[
                          styles.breadcrumbChip,
                          { backgroundColor: colors.accentSoft },
                        ]}
                      >
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.breadcrumbLinkText,
                            { color: colors.accentText },
                          ]}
                        >
                          {crumb.name}
                        </Text>
                      </Pressable>
                    )}
                  </View>
                );
              })}
            </ScrollView>

            {currentFolder ? (
              <View style={styles.subfolderMetaRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityHint="Toque longo ou toque para ver a data e hora exatas desta pasta"
                  onPress={() => setFolderActionsTarget(currentFolder)}
                  onLongPress={() => setFolderActionsTarget(currentFolder)}
                  style={styles.currentFolderStatusRow}
                >
                  <Ionicons
                    name="time-outline"
                    size={15}
                    color={colors.textMuted}
                  />
                  <Text
                    style={[
                      styles.currentFolderStatusText,
                      { color: colors.textMuted },
                    ]}
                  >
                    {formatLastModifiedLabel(
                      currentFolder.effectiveUpdatedAt,
                      now,
                    )}
                  </Text>
                </Pressable>

                <SyncStatusBadge />
              </View>
            ) : null}
          </View>
        )}

        {errorMessage ? (
          <View
            accessibilityRole="alert"
            style={[
              styles.errorBox,
              {
                backgroundColor: colors.dangerBg,
                borderColor: colors.dangerBorder,
              },
            ]}
          >
            <Text style={[styles.errorText, { color: colors.dangerText }]}>
              {errorMessage}
            </Text>
          </View>
        ) : null}

        {importProgress ? (
          <View
            style={[
              styles.progressBanner,
              {
                backgroundColor: colors.accentSoft,
                borderColor: colors.accentBorder,
              },
            ]}
          >
            <ActivityIndicator size="small" color={colors.accent} />
            <Text style={[styles.progressText, { color: colors.accentText }]}>
              Comprimindo e salvando imagens ({importProgress.current} de{' '}
              {importProgress.total})...
            </Text>
          </View>
        ) : null}

        {isLoading ? (
          <View style={styles.centeredState}>
            <ActivityIndicator size="large" color={colors.accent} />
            <Text style={[styles.loadingText, { color: colors.textMuted }]}>
              Carregando conteúdo...
            </Text>
          </View>
        ) : parentId === null ? (
          /* Tela Raiz: Lista de Pastas Principais */
          <>
            <View style={styles.toolbar}>
              <Text
                style={[styles.sectionTitle, { color: colors.textSecondary }]}
              >
                Pastas ({subfolders.length})
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => setIsCreateFolderOpen(true)}
                style={({ pressed }) => [
                  styles.primaryActionChip,
                  { backgroundColor: colors.accent },
                  pressed ? styles.actionChipPressed : null,
                ]}
              >
                <Ionicons name="add" size={20} color="#FFFFFF" />
                <Text style={styles.primaryActionChipText}>Nova pasta</Text>
              </Pressable>
            </View>

            <FlatList
              data={subfolders}
              keyExtractor={(item) => item.id}
              contentContainerStyle={[
                styles.listContent,
                subfolders.length === 0 ? styles.listEmptyContainer : null,
              ]}
              refreshControl={
                <RefreshControl
                  refreshing={isRefreshing}
                  onRefresh={() => {
                    void loadData('refresh');
                  }}
                  colors={[colors.accent]}
                  tintColor={colors.accent}
                />
              }
              ListEmptyComponent={
                <View
                  style={[
                    styles.emptyCard,
                    {
                      backgroundColor: colors.bgSurface,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.emptyIconCircle,
                      { backgroundColor: colors.accentSoft },
                    ]}
                  >
                    <Ionicons
                      name="folder-open-outline"
                      size={34}
                      color={colors.accentText}
                    />
                  </View>
                  <Text
                    style={[styles.emptyTitle, { color: colors.textPrimary }]}
                  >
                    Você ainda não criou nenhuma pasta
                  </Text>
                  <Text
                    style={[styles.emptyBody, { color: colors.textMuted }]}
                  >
                    Organize suas matérias criando pastas como
                    &ldquo;Faculdade&rdquo; e subpastas como &ldquo;Cálculo
                    II&rdquo; para guardar as fotos do seu caderno.
                  </Text>
                </View>
              }
              renderItem={({ item }) => renderFolderCard(item)}
            />
          </>
        ) : (
          /* Dentro de uma Pasta: Seção de Subpastas no cabeçalho + Grade de Miniaturas */
          <FlatList
            key={`folder-grid-${gridColumns}`}
            data={images}
            numColumns={gridColumns}
            keyExtractor={(item) => item.id}
            columnWrapperStyle={styles.gridRow}
            contentContainerStyle={styles.listContent}
            refreshControl={
              <RefreshControl
                refreshing={isRefreshing}
                onRefresh={() => {
                  void loadData('refresh');
                }}
                colors={[colors.accent]}
                tintColor={colors.accent}
              />
            }
            ListHeaderComponent={
              <View style={styles.subfolderHeaderBlock}>
                {/* Barra de ações rápidas da pasta: Subpasta + Galeria/Arquivos + Câmera */}
                <View style={styles.actionButtonsRow}>
                  <Pressable
                    accessibilityRole="button"
                    disabled={importProgress !== null}
                    onPress={() => {
                      void handlePickFromLibrary();
                    }}
                    style={({ pressed }) => [
                      styles.primaryActionChip,
                      { backgroundColor: colors.accent },
                      pressed ? styles.actionChipPressed : null,
                    ]}
                  >
                    <Ionicons
                      name="images-outline"
                      size={19}
                      color="#FFFFFF"
                    />
                    <Text style={styles.primaryActionChipText}>
                      {Platform.OS === 'web' ? 'Importar imagens' : 'Galeria'}
                    </Text>
                  </Pressable>

                  {Platform.OS !== 'web' ? (
                    <Pressable
                      accessibilityRole="button"
                      disabled={importProgress !== null}
                      onPress={() => {
                        void handleCaptureFromCamera();
                      }}
                      style={({ pressed }) => [
                        styles.secondaryActionChip,
                        {
                          backgroundColor: pressed
                            ? colors.bgSubtle
                            : colors.bgSurface,
                          borderColor: colors.borderStrong,
                        },
                      ]}
                    >
                      <Ionicons
                        name="camera-outline"
                        size={20}
                        color={colors.textPrimary}
                      />
                      <Text
                        style={[
                          styles.secondaryActionChipText,
                          { color: colors.textPrimary },
                        ]}
                      >
                        Câmera
                      </Text>
                    </Pressable>
                  ) : null}

                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setIsCreateFolderOpen(true)}
                    style={({ pressed }) => [
                      styles.secondaryActionChip,
                      {
                        backgroundColor: pressed
                          ? colors.bgSubtle
                          : colors.bgSurface,
                        borderColor: colors.borderStrong,
                      },
                    ]}
                  >
                    <Ionicons
                      name="folder-open-outline"
                      size={19}
                      color={colors.textPrimary}
                    />
                    <Text
                      style={[
                        styles.secondaryActionChipText,
                        { color: colors.textPrimary },
                      ]}
                    >
                      + Subpasta
                    </Text>
                  </Pressable>
                </View>

                {subfolders.length > 0 ? (
                  <View style={styles.subfoldersSection}>
                    <Text
                      style={[
                        styles.sectionTitle,
                        { color: colors.textSecondary },
                      ]}
                    >
                      Subpastas ({subfolders.length})
                    </Text>
                    <View style={styles.subfoldersList}>
                      {subfolders.map((folder) => renderFolderCard(folder))}
                    </View>
                  </View>
                ) : null}

                <View style={styles.imagesHeaderRow}>
                  <Text
                    style={[
                      styles.sectionTitle,
                      { color: colors.textSecondary },
                    ]}
                  >
                    Imagens ({images.length})
                  </Text>
                </View>
              </View>
            }
            ListEmptyComponent={
              <View
                style={[
                  styles.emptyCard,
                  {
                    backgroundColor: colors.bgSurface,
                    borderColor: colors.border,
                  },
                ]}
              >
                <View
                  style={[
                    styles.emptyIconCircle,
                    { backgroundColor: colors.accentSoft },
                  ]}
                >
                  <Ionicons
                    name="images-outline"
                    size={34}
                    color={colors.accentText}
                  />
                </View>
                <Text
                  style={[styles.emptyTitle, { color: colors.textPrimary }]}
                >
                  Nenhuma imagem nesta pasta
                </Text>
                <Text style={[styles.emptyBody, { color: colors.textMuted }]}>
                  {Platform.OS === 'web'
                    ? 'Clique em "Importar imagens" acima para selecionar fotos ou prints de estudo.'
                    : 'Use "Galeria" para importar várias fotos de uma vez ou "Câmera" para fotografar seu caderno.'}
                </Text>
              </View>
            }
            renderItem={({ item }) => (
              <View
                style={[
                  styles.gridCell,
                  { maxWidth: gridColumns === 3 ? '32.5%' : '49%' },
                ]}
              >
                <ImageThumbnailCard
                  item={item}
                  now={now}
                  onOpen={(target) => {
                    router.push({
                      pathname: '/image/[imageId]',
                      params: { imageId: target.id },
                    });
                  }}
                  onOpenActions={(target) => {
                    setImageActionsTarget(target);
                  }}
                />
              </View>
            )}
          />
        )}
      </View>

      {/* Modais de Pastas */}
      <FolderNameModal
        visible={isCreateFolderOpen}
        title={parentId === null ? 'Nova pasta' : 'Nova subpasta'}
        submitLabel="Criar"
        onClose={() => setIsCreateFolderOpen(false)}
        onSubmit={async (validName) => {
          if (!ownerId) {
            return;
          }
          await foldersRepository.createFolder({
            ownerId,
            parentId,
            name: validName,
          });
          await loadData('silent');
        }}
      />

      <FolderNameModal
        visible={renameFolderTarget !== null}
        title="Renomear pasta"
        submitLabel="Salvar"
        initialName={renameFolderTarget?.name ?? ''}
        onClose={() => setRenameFolderTarget(null)}
        onSubmit={async (validName) => {
          if (!ownerId || !renameFolderTarget) {
            return;
          }
          await foldersRepository.renameFolder({
            ownerId,
            folderId: renameFolderTarget.id,
            newName: validName,
          });
          await loadData('silent');
        }}
      />

      <FolderActionsModal
        folder={folderActionsTarget}
        onClose={() => setFolderActionsTarget(null)}
        onRename={(folder) => setRenameFolderTarget(folder)}
        onMove={(folder) => {
          void handleOpenMoveFolderModal(folder);
        }}
        onDelete={(folder) => {
          void handleDeleteFolder(folder);
        }}
      />

      <MoveFolderModal
        visible={moveFolderTarget !== null}
        folderName={moveFolderTarget?.name ?? ''}
        candidates={moveFolderCandidates}
        isLoadingCandidates={isLoadingFolderCandidates}
        onClose={() => setMoveFolderTarget(null)}
        onSelectTarget={async (targetParentId) => {
          if (!ownerId || !moveFolderTarget) {
            return;
          }
          await foldersRepository.moveFolder({
            ownerId,
            folderId: moveFolderTarget.id,
            targetParentId,
          });
          await loadData('silent');
        }}
      />

      {/* Modais de Imagens */}
      <ImageActionsModal
        image={imageActionsTarget}
        onClose={() => setImageActionsTarget(null)}
        onRename={(img) => setRenameImageTarget(img)}
        onMove={(img) => {
          void handleOpenMoveImageModal(img);
        }}
        onDelete={(img) => {
          void handleDeleteImage(img);
        }}
      />

      <ImageNameModal
        visible={renameImageTarget !== null}
        initialName={renameImageTarget?.name ?? ''}
        onClose={() => setRenameImageTarget(null)}
        onSubmit={async (validName) => {
          if (!ownerId || !renameImageTarget) {
            return;
          }
          await imagesRepository.renameImage({
            ownerId,
            imageId: renameImageTarget.id,
            newName: validName,
          });
          await loadData('silent');
        }}
      />

      <MoveImageModal
        visible={moveImageTarget !== null}
        imageName={moveImageTarget?.name ?? ''}
        options={moveImageOptions}
        isLoadingOptions={isLoadingImageMoveOptions}
        onClose={() => setMoveImageTarget(null)}
        onSelectFolder={async (targetFolderId) => {
          if (!ownerId || !moveImageTarget) {
            return;
          }
          await imagesRepository.moveImage({
            ownerId,
            imageId: moveImageTarget.id,
            targetFolderId,
          });
          await loadData('silent');
        }}
      />

      {/* Caixa suspensa minimalista de Configurações logo abaixo do botão de engrenagem */}
      <SettingsPopover
        visible={isSettingsOpen}
        showAccountSection
        topOffset={112}
        onClose={() => setIsSettingsOpen(false)}
      />

      {/* Snackbar flutuante de "Desfazer" unificado */}
      <UndoSnackbar
        visible={pendingUndo !== null}
        message={undoMessage}
        isUndoing={isUndoing}
        onUndo={() => {
          void handleUndoDelete();
        }}
        onDismiss={() => {
          void handleDismissUndo();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
  },
  contentColumn: {
    flex: 1,
    width: '100%',
    maxWidth: 820,
  },
  topUserBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 8,
    gap: 12,
  },
  userTexts: {
    flex: 1,
    gap: 2,
  },
  greetingText: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
  },
  helperHint: {
    fontSize: 12,
    color: '#64748B',
  },
  topUserActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  settingsIconButton: {
    width: 48,
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  signOutButton: {
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  signOutPressed: {
    backgroundColor: '#F1F5F9',
  },
  signOutText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#334155',
  },
  breadcrumbBar: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 4,
    gap: 4,
  },
  breadcrumbScroll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  breadcrumbSegment: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  breadcrumbChip: {
    minHeight: 40,
    paddingHorizontal: 10,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#EFF6FF',
  },
  breadcrumbChipCurrent: {
    minHeight: 40,
    paddingHorizontal: 10,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E2E8F0',
  },
  breadcrumbLinkText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1D4ED8',
    maxWidth: 160,
  },
  breadcrumbCurrentText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
    maxWidth: 180,
  },
  currentFolderStatusRow: {
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 2,
    paddingHorizontal: 4,
  },
  subfolderMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  currentFolderStatusText: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '500',
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 12,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#334155',
  },
  actionButtonsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
  },
  primaryActionChip: {
    minHeight: 48,
    paddingHorizontal: 15,
    borderRadius: 12,
    backgroundColor: '#1D4ED8',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  actionChipPressed: {
    opacity: 0.88,
  },
  primaryActionChipText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  secondaryActionChip: {
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  secondaryChipPressed: {
    backgroundColor: '#F1F5F9',
  },
  secondaryActionChipText: {
    color: '#1E293B',
    fontSize: 14,
    fontWeight: '700',
  },
  progressBanner: {
    marginHorizontal: 16,
    marginBottom: 8,
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  progressText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: '#1E40AF',
  },
  errorBox: {
    marginHorizontal: 16,
    marginBottom: 8,
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  errorText: {
    fontSize: 14,
    color: '#B91C1C',
  },
  centeredState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  loadingText: {
    fontSize: 14,
    color: '#64748B',
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 96,
    gap: 12,
  },
  listEmptyContainer: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  subfolderHeaderBlock: {
    gap: 12,
    marginBottom: 4,
  },
  subfoldersSection: {
    gap: 8,
  },
  subfoldersList: {
    gap: 10,
  },
  imagesHeaderRow: {
    paddingTop: 4,
  },
  gridRow: {
    gap: 12,
  },
  gridCell: {
    flex: 1,
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 28,
    alignItems: 'center',
    gap: 10,
  },
  emptyIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    textAlign: 'center',
  },
  emptyBody: {
    fontSize: 14,
    lineHeight: 21,
    color: '#64748B',
    textAlign: 'center',
  },
  folderCard: {
    minHeight: 72,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingRight: 8,
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
  },
  folderMainTrigger: {
    flex: 1,
    minHeight: 72,
    paddingLeft: 14,
    paddingRight: 8,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  folderCardPressed: {
    backgroundColor: '#F8FAFC',
  },
  folderIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 13,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  folderInfo: {
    flex: 1,
    gap: 3,
  },
  folderTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  folderName: {
    flexShrink: 1,
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  countBadge: {
    backgroundColor: '#E2E8F0',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  countBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  folderUpdatedText: {
    fontSize: 13,
    color: '#64748B',
  },
  moreButton: {
    width: 48,
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreButtonPressed: {
    backgroundColor: '#E2E8F0',
  },
});
