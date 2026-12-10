import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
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
import { PrimaryButton } from '@/shared/ui/primary-button';
import { UndoSnackbar } from '@/shared/ui/undo-snackbar';
import { formatLastModifiedLabel } from '@/shared/utils/relative-time';
import { useNowTicker } from '@/shared/utils/use-now-ticker';

export interface FolderBrowserProps {
  parentId: string | null;
}

export function FolderBrowser({ parentId }: FolderBrowserProps) {
  const router = useRouter();
  const navigation = useNavigation();
  const { user, displayName, signOut } = useAuth();
  const now = useNowTicker(30_000);
  const repository = useMemo(() => getFoldersRepository(), []);

  const [currentFolder, setCurrentFolder] = useState<FolderListItem | null>(
    null,
  );
  const [breadcrumbs, setBreadcrumbs] = useState<FolderBreadcrumbItem[]>([]);
  const [children, setChildren] = useState<FolderListItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [missingFolder, setMissingFolder] = useState(false);

  // Estados de modais e ações
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [actionsTarget, setActionsTarget] = useState<FolderListItem | null>(
    null,
  );
  const [renameTarget, setRenameTarget] = useState<FolderListItem | null>(null);
  const [moveTarget, setMoveTarget] = useState<FolderListItem | null>(null);
  const [moveCandidates, setMoveCandidates] = useState<FolderMoveCandidate[]>(
    [],
  );
  const [isLoadingCandidates, setIsLoadingCandidates] = useState(false);

  // Estado do snackbar de "Desfazer" na exclusão
  const [lastDeletedSnapshot, setLastDeletedSnapshot] =
    useState<DeletedSubtreeSnapshot | null>(null);
  const [isUndoing, setIsUndoing] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);

  const ownerId = user?.id ?? null;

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
          const ctx = await repository.getFolderContext({
            ownerId,
            folderId: parentId,
          });

          if (!ctx.folder) {
            setMissingFolder(true);
            setCurrentFolder(null);
            setBreadcrumbs([]);
            setChildren([]);
            return;
          }

          setMissingFolder(false);
          setCurrentFolder(ctx.folder);
          setBreadcrumbs(ctx.breadcrumbs);
          navigation.setOptions({ title: ctx.folder.name });
        } else {
          setMissingFolder(false);
          setCurrentFolder(null);
          setBreadcrumbs([]);
        }

        const list = await repository.listChildren({
          ownerId,
          parentId,
        });
        setChildren(list);
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Não foi possível carregar as pastas.',
        );
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [navigation, ownerId, parentId, repository],
  );

  useFocusEffect(
    useCallback(() => {
      void loadData(children.length === 0 ? 'initial' : 'silent');
    }, [children.length, loadData]),
  );

  const handleOpenMoveModal = async (folder: FolderListItem) => {
    if (!ownerId) {
      return;
    }
    setMoveTarget(folder);
    setIsLoadingCandidates(true);
    try {
      const list = await repository.listMoveCandidates({
        ownerId,
        movingFolderId: folder.id,
      });
      setMoveCandidates(list);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Não foi possível carregar os destinos.',
      );
      setMoveTarget(null);
    } finally {
      setIsLoadingCandidates(false);
    }
  };

  const handleDeleteFolder = async (folder: FolderListItem) => {
    if (!ownerId) {
      return;
    }
    setErrorMessage(null);
    try {
      const snapshot = await repository.softDeleteFolderSubtree({
        ownerId,
        folderId: folder.id,
      });
      setLastDeletedSnapshot(snapshot);
      await loadData('silent');
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Não foi possível excluir a pasta.',
      );
    }
  };

  const handleUndoDelete = async () => {
    if (!ownerId || !lastDeletedSnapshot || isUndoing) {
      return;
    }
    setIsUndoing(true);
    setErrorMessage(null);
    try {
      await repository.restoreFolderSubtree({
        ownerId,
        snapshot: lastDeletedSnapshot,
      });
      setLastDeletedSnapshot(null);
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
      <View style={styles.centeredState}>
        <Ionicons name="alert-circle-outline" size={44} color="#64748B" />
        <Text style={styles.emptyTitle}>Pasta não encontrada</Text>
        <Text style={styles.emptyBody}>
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

  return (
    <View style={styles.screen}>
      <View style={styles.contentColumn}>
        {/* Cabeçalho superior: saudação na raiz OU breadcrumbs dentro de subpastas */}
        {parentId === null ? (
          <View style={styles.topUserBar}>
            <View style={styles.userTexts}>
              <Text numberOfLines={1} style={styles.greetingText}>
                Olá, {displayName}
              </Text>
              <Text style={styles.helperHint}>
                Toque para abrir · Toque longo para detalhes e ações
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Sair da conta"
              disabled={isSigningOut}
              onPress={() => {
                void handleSignOut();
              }}
              style={({ pressed }) => [
                styles.signOutButton,
                pressed ? styles.signOutPressed : null,
              ]}
            >
              <Ionicons name="log-out-outline" size={20} color="#334155" />
              <Text style={styles.signOutText}>Sair</Text>
            </Pressable>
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
                style={styles.breadcrumbChip}
              >
                <Ionicons name="home-outline" size={16} color="#1D4ED8" />
                <Text style={styles.breadcrumbLinkText}>Início</Text>
              </Pressable>

              {breadcrumbs.map((crumb, index) => {
                const isLast = index === breadcrumbs.length - 1;
                return (
                  <View key={crumb.id} style={styles.breadcrumbSegment}>
                    <Ionicons
                      name="chevron-forward"
                      size={15}
                      color="#94A3B8"
                    />
                    {isLast ? (
                      <View style={styles.breadcrumbChipCurrent}>
                        <Text
                          numberOfLines={1}
                          style={styles.breadcrumbCurrentText}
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
                        style={styles.breadcrumbChip}
                      >
                        <Text
                          numberOfLines={1}
                          style={styles.breadcrumbLinkText}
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
              <Pressable
                accessibilityRole="button"
                accessibilityHint="Toque longo ou toque para ver a data e hora exatas desta pasta"
                onPress={() => setActionsTarget(currentFolder)}
                onLongPress={() => setActionsTarget(currentFolder)}
                style={styles.currentFolderStatusRow}
              >
                <Ionicons name="time-outline" size={15} color="#64748B" />
                <Text style={styles.currentFolderStatusText}>
                  {formatLastModifiedLabel(
                    currentFolder.effectiveUpdatedAt,
                    now,
                  )}
                </Text>
              </Pressable>
            ) : null}
          </View>
        )}

        {/* Barra de ação primária */}
        <View style={styles.toolbar}>
          <Text style={styles.sectionTitle}>
            {parentId === null ? 'Pastas' : 'Subpastas'} ({children.length})
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => setIsCreateOpen(true)}
            style={({ pressed }) => [
              styles.newFolderButton,
              pressed ? styles.newFolderPressed : null,
            ]}
          >
            <Ionicons name="add" size={22} color="#FFFFFF" />
            <Text style={styles.newFolderText}>
              {parentId === null ? 'Nova pasta' : 'Nova subpasta'}
            </Text>
          </Pressable>
        </View>

        {errorMessage ? (
          <View accessibilityRole="alert" style={styles.errorBox}>
            <Text style={styles.errorText}>{errorMessage}</Text>
          </View>
        ) : null}

        {isLoading ? (
          <View style={styles.centeredState}>
            <ActivityIndicator size="large" color="#1D4ED8" />
            <Text style={styles.loadingText}>Carregando pastas...</Text>
          </View>
        ) : (
          <FlatList
            data={children}
            keyExtractor={(item) => item.id}
            contentContainerStyle={[
              styles.listContent,
              children.length === 0 ? styles.listEmptyContainer : null,
            ]}
            refreshControl={
              <RefreshControl
                refreshing={isRefreshing}
                onRefresh={() => {
                  void loadData('refresh');
                }}
                colors={['#1D4ED8']}
              />
            }
            ListEmptyComponent={
              <View style={styles.emptyCard}>
                <View style={styles.emptyIconCircle}>
                  <Ionicons
                    name="folder-open-outline"
                    size={34}
                    color="#1D4ED8"
                  />
                </View>
                <Text style={styles.emptyTitle}>
                  {parentId === null
                    ? 'Você ainda não criou nenhuma pasta'
                    : 'Nenhuma subpasta aqui dentro'}
                </Text>
                <Text style={styles.emptyBody}>
                  {parentId === null
                    ? 'Organize suas matérias criando pastas como "Faculdade" e subpastas como "Cálculo II".'
                    : 'Crie subpastas para dividir assuntos, listas ou provas desta disciplina.'}
                </Text>
              </View>
            }
            renderItem={({ item }) => (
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
                  setActionsTarget(item);
                }}
                style={({ pressed }) => [
                  styles.folderCard,
                  pressed ? styles.folderCardPressed : null,
                ]}
              >
                <View style={styles.folderIconWrap}>
                  <Ionicons name="folder" size={26} color="#1D4ED8" />
                </View>

                <View style={styles.folderInfo}>
                  <View style={styles.folderTitleRow}>
                    <Text numberOfLines={1} style={styles.folderName}>
                      {item.name}
                    </Text>
                    {item.directSubfolderCount > 0 ? (
                      <View style={styles.countBadge}>
                        <Text style={styles.countBadgeText}>
                          {item.directSubfolderCount}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text numberOfLines={1} style={styles.folderUpdatedText}>
                    {formatLastModifiedLabel(item.effectiveUpdatedAt, now)}
                  </Text>
                </View>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Opções e data exata da pasta ${item.name}`}
                  hitSlop={8}
                  onPress={() => {
                    setActionsTarget(item);
                  }}
                  style={({ pressed }) => [
                    styles.moreButton,
                    pressed ? styles.moreButtonPressed : null,
                  ]}
                >
                  <Ionicons
                    name="ellipsis-vertical"
                    size={20}
                    color="#475569"
                  />
                </Pressable>
              </Pressable>
            )}
          />
        )}
      </View>

      {/* Modal: Criar nova pasta / subpasta */}
      <FolderNameModal
        visible={isCreateOpen}
        title={parentId === null ? 'Nova pasta' : 'Nova subpasta'}
        submitLabel="Criar"
        onClose={() => setIsCreateOpen(false)}
        onSubmit={async (validName) => {
          if (!ownerId) {
            return;
          }
          await repository.createFolder({
            ownerId,
            parentId,
            name: validName,
          });
          await loadData('silent');
        }}
      />

      {/* Modal: Renomear pasta */}
      <FolderNameModal
        visible={renameTarget !== null}
        title="Renomear pasta"
        submitLabel="Salvar"
        initialName={renameTarget?.name ?? ''}
        onClose={() => setRenameTarget(null)}
        onSubmit={async (validName) => {
          if (!ownerId || !renameTarget) {
            return;
          }
          await repository.renameFolder({
            ownerId,
            folderId: renameTarget.id,
            newName: validName,
          });
          await loadData('silent');
        }}
      />

      {/* Modal: Toque longo -> Data/hora exatas + Ações */}
      <FolderActionsModal
        folder={actionsTarget}
        onClose={() => setActionsTarget(null)}
        onRename={(folder) => setRenameTarget(folder)}
        onMove={(folder) => {
          void handleOpenMoveModal(folder);
        }}
        onDelete={(folder) => {
          void handleDeleteFolder(folder);
        }}
      />

      {/* Modal: Mover pasta com proteção contra ciclos */}
      <MoveFolderModal
        visible={moveTarget !== null}
        folderName={moveTarget?.name ?? ''}
        candidates={moveCandidates}
        isLoadingCandidates={isLoadingCandidates}
        onClose={() => setMoveTarget(null)}
        onSelectTarget={async (targetParentId) => {
          if (!ownerId || !moveTarget) {
            return;
          }
          const movedIsCurrent = moveTarget.id === parentId;
          await repository.moveFolder({
            ownerId,
            folderId: moveTarget.id,
            targetParentId,
          });
          await loadData('silent');
          if (movedIsCurrent) {
            // Atualiza trilha breadcrumb da própria pasta aberta
            await loadData('silent');
          }
        }}
      />

      {/* Snackbar temporário de "Desfazer" ao excluir */}
      <UndoSnackbar
        visible={lastDeletedSnapshot !== null}
        message={
          lastDeletedSnapshot
            ? `Pasta "${lastDeletedSnapshot.rootFolderName}" excluída.`
            : ''
        }
        isUndoing={isUndoing}
        onUndo={() => {
          void handleUndoDelete();
        }}
        onDismiss={() => {
          setLastDeletedSnapshot(null);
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
    maxWidth: 760,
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
    paddingBottom: 6,
    gap: 6,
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
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingVertical: 4,
    paddingHorizontal: 4,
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
  newFolderButton: {
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: '#1D4ED8',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  newFolderPressed: {
    opacity: 0.88,
  },
  newFolderText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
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
    gap: 10,
  },
  listEmptyContainer: {
    flexGrow: 1,
    justifyContent: 'center',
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
    minHeight: 74,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingLeft: 14,
    paddingRight: 8,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  folderCardPressed: {
    backgroundColor: '#F1F5F9',
    borderColor: '#CBD5E1',
  },
  folderIconWrap: {
    width: 46,
    height: 46,
    borderRadius: 13,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  folderInfo: {
    flex: 1,
    gap: 4,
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
