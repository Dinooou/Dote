import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRouter } from 'expo-router';
import type {
  AnnotationStroke,
  AnnotationsStrokesPayloadV1,
} from '@/core/supabase/database.types';
import { DrawingToolbar } from '@/features/annotations/components/drawing-toolbar';
import { SkiaStageHost } from '@/features/annotations/components/skia-stage-host';
import {
  type AnnotationHistoryState,
  appendStrokeToHistory,
  createAnnotationHistory,
  eraseStrokeFromHistory,
  redoAnnotationHistory,
  undoAnnotationHistory,
} from '@/features/annotations/history';
import { getAnnotationsRepository } from '@/features/annotations/repository';
import {
  type EditorTool,
  HIGHLIGHTER_WIDTH_PRESETS,
  PEN_WIDTH_PRESETS,
} from '@/features/annotations/types';
import { useAuth } from '@/features/auth/auth-context';
import { ImageActionsModal } from '@/features/images/components/image-actions-modal';
import { ImageNameModal } from '@/features/images/components/image-name-modal';
import { MoveImageModal } from '@/features/images/components/move-image-modal';
import { getImagesRepository } from '@/features/images/repository';
import type {
  DeletedImageSnapshot,
  ImageFolderTargetOption,
  ImageListItem,
} from '@/features/images/types';
import { usePreferences } from '@/features/settings/preferences-context';
import { PrimaryButton } from '@/shared/ui/primary-button';
import { formatLastModifiedLabel } from '@/shared/utils/relative-time';
import { useNowTicker } from '@/shared/utils/use-now-ticker';

export interface ImageViewerScreenProps {
  imageId: string;
}

const SAVE_DEBOUNCE_MS = 450;

export function ImageViewerScreen({ imageId }: ImageViewerScreenProps) {
  const router = useRouter();
  const navigation = useNavigation();
  const { user } = useAuth();
  const { smoothStrokeEnabled } = usePreferences();
  const now = useNowTicker(30_000);

  const imagesRepository = useMemo(() => getImagesRepository(), []);
  const annotationsRepository = useMemo(() => getAnnotationsRepository(), []);

  const [image, setImage] = useState<ImageListItem | null>(null);
  const [history, setHistory] = useState<AnnotationHistoryState>(() =>
    createAnnotationHistory([]),
  );
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>(
    'idle',
  );

  // Estado das ferramentas de desenho (lembrando cor e espessura separadas para caneta vs marca-texto)
  const [activeTool, setActiveTool] = useState<EditorTool>('pen');
  const [penColor, setPenColor] = useState<string>('#1D4ED8');
  const [penWidth, setPenWidth] = useState<number>(PEN_WIDTH_PRESETS[1].width);
  const [highlighterColor, setHighlighterColor] = useState<string>('#FACC15');
  const [highlighterWidth, setHighlighterWidth] = useState<number>(
    HIGHLIGHTER_WIDTH_PRESETS[1].width,
  );

  // Modais de gestão da imagem
  const [isActionsOpen, setIsActionsOpen] = useState(false);
  const [isRenameOpen, setIsRenameOpen] = useState(false);
  const [isMoveOpen, setIsMoveOpen] = useState(false);
  const [moveOptions, setMoveOptions] = useState<ImageFolderTargetOption[]>([]);
  const [isLoadingMoveOptions, setIsLoadingMoveOptions] = useState(false);

  const pendingPurgeRef = useRef<DeletedImageSnapshot | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirtyStrokesRef = useRef<AnnotationStroke[] | null>(null);

  const ownerId = user?.id ?? null;

  const persistStrokesNow = useCallback(
    async (strokesToSave: AnnotationStroke[]) => {
      if (!ownerId) {
        return;
      }
      const payload: AnnotationsStrokesPayloadV1 = {
        version: 1,
        strokes: strokesToSave,
      };
      setSaveStatus('saving');
      try {
        const saved = await annotationsRepository.saveStrokes({
          ownerId,
          imageId,
          payload,
        });
        setSaveStatus('saved');
        setImage((prev) =>
          prev
            ? {
                ...prev,
                effectiveUpdatedAt: saved.updatedAt,
              }
            : prev,
        );
      } catch {
        setSaveStatus('error');
      }
    },
    [annotationsRepository, imageId, ownerId],
  );

  const scheduleDebouncedSave = useCallback(
    (nextStrokes: AnnotationStroke[]) => {
      dirtyStrokesRef.current = nextStrokes;
      setSaveStatus('saving');

      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }

      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null;
        const snapshot = dirtyStrokesRef.current;
        dirtyStrokesRef.current = null;
        if (snapshot) {
          void persistStrokesNow(snapshot);
        }
      }, SAVE_DEBOUNCE_MS);
    },
    [persistStrokesNow],
  );

  // Ao sair da tela: descarrega imediatamente qualquer salvamento pendente (flush)
  // e consolida eventual limpeza de binário caso a imagem tenha sido excluída.
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }

      const unsaved = dirtyStrokesRef.current;
      if (unsaved && ownerId && !pendingPurgeRef.current) {
        dirtyStrokesRef.current = null;
        void annotationsRepository.saveStrokes({
          ownerId,
          imageId,
          payload: { version: 1, strokes: unsaved },
        });
      }

      const pendingPurge = pendingPurgeRef.current;
      if (pendingPurge && ownerId) {
        pendingPurgeRef.current = null;
        void imagesRepository.purgeDeletedImageBinaries({
          ownerId,
          snapshot: pendingPurge,
        });
      }
    };
  }, [annotationsRepository, imageId, imagesRepository, ownerId]);

  const loadInitialData = useCallback(async () => {
    if (!ownerId) {
      return;
    }
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const [loadedImage, loadedAnnotation] = await Promise.all([
        imagesRepository.getImageById({ ownerId, imageId }),
        annotationsRepository.getByImageId({ ownerId, imageId }),
      ]);

      setImage(loadedImage);
      if (loadedImage) {
        navigation.setOptions({ title: loadedImage.name });
      }

      setHistory(
        createAnnotationHistory(loadedAnnotation?.strokes.strokes ?? []),
      );
      setSaveStatus('idle');
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Não foi possível abrir esta anotação.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [annotationsRepository, imageId, imagesRepository, navigation, ownerId]);

  useEffect(() => {
    void loadInitialData();
  }, [loadInitialData]);

  // ---------------------------------------------------------------------------
  // Handlers de edição (Commit, Erase, Undo, Redo)
  // ---------------------------------------------------------------------------

  const handleCommitStroke = useCallback(
    (stroke: AnnotationStroke) => {
      setHistory((prev) => {
        const next = appendStrokeToHistory(prev, stroke);
        if (next !== prev) {
          scheduleDebouncedSave(next.present);
        }
        return next;
      });
    },
    [scheduleDebouncedSave],
  );

  const handleEraseStroke = useCallback(
    (strokeId: string) => {
      setHistory((prev) => {
        const { nextState, didErase } = eraseStrokeFromHistory(prev, strokeId);
        if (didErase) {
          scheduleDebouncedSave(nextState.present);
        }
        return nextState;
      });
    },
    [scheduleDebouncedSave],
  );

  const handleUndo = useCallback(() => {
    setHistory((prev) => {
      const next = undoAnnotationHistory(prev);
      if (next !== prev) {
        scheduleDebouncedSave(next.present);
      }
      return next;
    });
  }, [scheduleDebouncedSave]);

  const handleRedo = useCallback(() => {
    setHistory((prev) => {
      const next = redoAnnotationHistory(prev);
      if (next !== prev) {
        scheduleDebouncedSave(next.present);
      }
      return next;
    });
  }, [scheduleDebouncedSave]);

  // ---------------------------------------------------------------------------
  // Ações de metadados da imagem (Renomear, Mover, Excluir)
  // ---------------------------------------------------------------------------

  const handleOpenMove = async (target: ImageListItem) => {
    if (!ownerId) {
      return;
    }
    setIsMoveOpen(true);
    setIsLoadingMoveOptions(true);
    try {
      const opts = await imagesRepository.listTargetFoldersForMove({
        ownerId,
        currentFolderId: target.folderId,
      });
      setMoveOptions(opts);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Não foi possível carregar as pastas.',
      );
      setIsMoveOpen(false);
    } finally {
      setIsLoadingMoveOptions(false);
    }
  };

  const handleDelete = async (target: ImageListItem) => {
    if (!ownerId) {
      return;
    }
    try {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      dirtyStrokesRef.current = null;

      const snapshot = await imagesRepository.softDeleteImage({
        ownerId,
        imageId: target.id,
      });
      pendingPurgeRef.current = snapshot;
      router.replace({
        pathname: '/folder/[folderId]',
        params: { folderId: target.folderId },
      });
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Não foi possível excluir a imagem.',
      );
    }
  };

  if (isLoading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#60A5FA" />
        <Text style={styles.loadingText}>Carregando anotação...</Text>
      </View>
    );
  }

  if (!image) {
    return (
      <View style={styles.centered}>
        <Ionicons name="image-outline" size={44} color="#94A3B8" />
        <Text style={styles.emptyTitle}>Imagem não encontrada</Text>
        <PrimaryButton
          title="Voltar"
          onPress={() => {
            if (router.canGoBack()) {
              router.back();
            } else {
              router.replace('/');
            }
          }}
        />
      </View>
    );
  }

  const displayUri = image.fullImageUrl ?? image.thumbnailUrl;
  const activeColor =
    activeTool === 'highlighter' ? highlighterColor : penColor;
  const activeWidth =
    activeTool === 'highlighter' ? highlighterWidth : penWidth;

  const saveBadgeLabel =
    saveStatus === 'saving'
      ? 'Salvando...'
      : saveStatus === 'saved'
        ? 'Salvo'
        : saveStatus === 'error'
          ? 'Erro ao salvar'
          : null;

  return (
    <View style={styles.screen}>
      {/* Barra superior informativa: Última alteração + status de salvamento + Configurações + Opções */}
      <View style={styles.topMetaBar}>
        <Pressable
          accessibilityRole="button"
          onPress={() => setIsActionsOpen(true)}
          onLongPress={() => setIsActionsOpen(true)}
          style={styles.metaTextWrap}
        >
          <Ionicons name="time-outline" size={15} color="#CBD5E1" />
          <Text numberOfLines={1} style={styles.metaText}>
            {formatLastModifiedLabel(image.effectiveUpdatedAt, now)}
            {saveBadgeLabel ? ` · ${saveBadgeLabel}` : ''}
          </Text>
        </Pressable>

        <View style={styles.topRightActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Abrir Configurações (Traço suave)"
            onPress={() => {
              router.push('/settings');
            }}
            style={({ pressed }) => [
              styles.iconHeaderButton,
              pressed ? styles.optionsPressed : null,
            ]}
          >
            <Ionicons
              name={smoothStrokeEnabled ? 'brush' : 'settings-outline'}
              size={19}
              color={smoothStrokeEnabled ? '#60A5FA' : '#F8FAFC'}
            />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Detalhes e opções da imagem"
            onPress={() => setIsActionsOpen(true)}
            style={({ pressed }) => [
              styles.optionsButton,
              pressed ? styles.optionsPressed : null,
            ]}
          >
            <Ionicons name="ellipsis-horizontal" size={20} color="#F8FAFC" />
          </Pressable>
        </View>
      </View>

      {errorMessage ? (
        <View accessibilityRole="alert" style={styles.errorBox}>
          <Text style={styles.errorText}>{errorMessage}</Text>
        </View>
      ) : null}

      {/* Palco principal do Skia: imagem original ao fundo + camada editável de traços */}
      <View style={styles.canvasArea}>
        {displayUri ? (
          <SkiaStageHost
            imageUri={displayUri}
            imageWidth={image.width}
            imageHeight={image.height}
            strokes={history.present}
            activeTool={activeTool}
            activeColor={activeColor}
            activeWidth={activeWidth}
            smoothStrokeEnabled={smoothStrokeEnabled}
            onCommitStroke={handleCommitStroke}
            onEraseStroke={handleEraseStroke}
          />
        ) : (
          <View style={styles.centered}>
            <Text style={styles.loadingText}>
              Arquivo de imagem indisponível.
            </Text>
          </View>
        )}
      </View>

      {/* Barra inferior de ferramentas de desenho */}
      <DrawingToolbar
        activeTool={activeTool}
        activeColor={activeColor}
        activeWidth={activeWidth}
        canUndo={history.undoStack.length > 0}
        canRedo={history.redoStack.length > 0}
        onSelectTool={setActiveTool}
        onSelectColor={(hex) => {
          if (activeTool === 'highlighter') {
            setHighlighterColor(hex);
          } else {
            setPenColor(hex);
          }
        }}
        onSelectWidth={(w) => {
          if (activeTool === 'highlighter') {
            setHighlighterWidth(w);
          } else {
            setPenWidth(w);
          }
        }}
        onUndo={handleUndo}
        onRedo={handleRedo}
      />

      <ImageActionsModal
        image={isActionsOpen ? image : null}
        onClose={() => setIsActionsOpen(false)}
        onRename={() => setIsRenameOpen(true)}
        onMove={(target) => {
          void handleOpenMove(target);
        }}
        onDelete={(target) => {
          void handleDelete(target);
        }}
      />

      <ImageNameModal
        visible={isRenameOpen}
        initialName={image.name}
        onClose={() => setIsRenameOpen(false)}
        onSubmit={async (validName) => {
          if (!ownerId) {
            return;
          }
          await imagesRepository.renameImage({
            ownerId,
            imageId: image.id,
            newName: validName,
          });
          setImage((prev) => (prev ? { ...prev, name: validName } : prev));
          navigation.setOptions({ title: validName });
        }}
      />

      <MoveImageModal
        visible={isMoveOpen}
        imageName={image.name}
        options={moveOptions}
        isLoadingOptions={isLoadingMoveOptions}
        onClose={() => setIsMoveOpen(false)}
        onSelectFolder={async (targetFolderId) => {
          if (!ownerId) {
            return;
          }
          await imagesRepository.moveImage({
            ownerId,
            imageId: image.id,
            targetFolderId,
          });
          router.replace({
            pathname: '/folder/[folderId]',
            params: { folderId: targetFolderId },
          });
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  centered: {
    flex: 1,
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 14,
  },
  loadingText: {
    fontSize: 15,
    color: '#CBD5E1',
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#F8FAFC',
  },
  topMetaBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: '#1E293B',
    gap: 10,
  },
  metaTextWrap: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metaText: {
    fontSize: 13,
    color: '#E2E8F0',
    fontWeight: '500',
  },
  topRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconHeaderButton: {
    width: 44,
    height: 44,
    borderRadius: 11,
    backgroundColor: '#334155',
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionsButton: {
    width: 44,
    height: 44,
    borderRadius: 11,
    backgroundColor: '#334155',
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionsPressed: {
    backgroundColor: '#475569',
  },
  errorBox: {
    margin: 12,
    backgroundColor: '#FEF2F2',
    borderRadius: 12,
    padding: 12,
  },
  errorText: {
    fontSize: 14,
    color: '#B91C1C',
  },
  canvasArea: {
    flex: 1,
  },
});
