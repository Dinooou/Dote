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
  AnnotationPostItItem,
  AnnotationStroke,
  AnnotationTextItem,
  StrokeTool,
} from '@/core/supabase/database.types';
import { ColorMatrixPickerModal } from '@/features/annotations/components/color-matrix-picker-modal';
import {
  DrawingToolbar,
  isBrushOrEraserTool,
} from '@/features/annotations/components/drawing-toolbar';
import { LayersPanelModal } from '@/features/annotations/components/layers-panel-modal';
import {
  type PostItDraft,
  PostItEditorModal,
} from '@/features/annotations/components/postit-editor-modal';
import { SkiaStageHost } from '@/features/annotations/components/skia-stage-host';
import {
  type TextItemDraft,
  TextItemEditorModal,
} from '@/features/annotations/components/text-item-editor-modal';
import {
  type AnnotationHistoryState,
  appendStrokeToHistory,
  commitDocumentChange,
  createAnnotationHistory,
  redoAnnotationHistory,
  serializeDocumentToPayload,
  undoAnnotationHistory,
  updateDocumentSelectionOnly,
} from '@/features/annotations/history';
import { getAnnotationsRepository } from '@/features/annotations/repository';
import {
  type AnnotationDocument,
  type BrushSettings,
  type BrushSettingsMap,
  DEFAULT_BRUSH_SETTINGS,
  type EditorTool,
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
import { generateUuid } from '@/shared/utils/uuid';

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
    createAnnotationHistory(null),
  );
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<
    'idle' | 'saving' | 'saved' | 'error'
  >('idle');

  // Ferramentas estilo Sketchbook: cada pincel/borracha lembra sua própria cor, espessura, dureza e opacidade
  const [activeTool, setActiveTool] = useState<EditorTool>('pen');
  const [lastBrushTool, setLastBrushTool] = useState<StrokeTool>('pen');
  const [brushMap, setBrushMap] = useState<BrushSettingsMap>(() => ({
    pen: { ...DEFAULT_BRUSH_SETTINGS.pen },
    pencil: { ...DEFAULT_BRUSH_SETTINGS.pencil },
    brush: { ...DEFAULT_BRUSH_SETTINGS.brush },
    highlighter: { ...DEFAULT_BRUSH_SETTINGS.highlighter },
    eraser: { ...DEFAULT_BRUSH_SETTINGS.eraser },
  }));

  // Modais de recursos do Sketchbook (Matriz de Cor, Camadas, Texto Rich e Post-its)
  const [isColorMatrixOpen, setIsColorMatrixOpen] = useState(false);
  const [isLayersOpen, setIsLayersOpen] = useState(false);
  const [textModalState, setTextModalState] = useState<{
    visible: boolean;
    coords: { x: number; y: number } | null;
    existingItem: AnnotationTextItem | null;
  }>({
    visible: false,
    coords: null,
    existingItem: null,
  });
  const [postItModalState, setPostItModalState] = useState<{
    visible: boolean;
    coords: { x: number; y: number } | null;
    existingItem: AnnotationPostItItem | null;
  }>({
    visible: false,
    coords: null,
    existingItem: null,
  });

  // Modais de gestão da imagem
  const [isActionsOpen, setIsActionsOpen] = useState(false);
  const [isRenameOpen, setIsRenameOpen] = useState(false);
  const [isMoveOpen, setIsMoveOpen] = useState(false);
  const [moveOptions, setMoveOptions] = useState<ImageFolderTargetOption[]>([]);
  const [isLoadingMoveOptions, setIsLoadingMoveOptions] = useState(false);

  const pendingPurgeRef = useRef<DeletedImageSnapshot | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirtyDocRef = useRef<AnnotationDocument | null>(null);

  const ownerId = user?.id ?? null;

  const currentStrokeTool: StrokeTool = isBrushOrEraserTool(activeTool)
    ? activeTool
    : lastBrushTool;
  const activeBrushSettings = brushMap[currentStrokeTool];

  const handleSelectTool = useCallback((tool: EditorTool) => {
    setActiveTool(tool);
    if (isBrushOrEraserTool(tool)) {
      setLastBrushTool(tool);
    }
  }, []);

  const handleUpdateBrush = useCallback(
    (patch: Partial<BrushSettings>) => {
      setBrushMap((prev) => ({
        ...prev,
        [currentStrokeTool]: {
          ...prev[currentStrokeTool],
          ...patch,
        },
      }));
    },
    [currentStrokeTool],
  );

  // ---------------------------------------------------------------------------
  // Persistência automática (Debounce 450 ms + Flush ao sair da tela)
  // ---------------------------------------------------------------------------

  const persistDocumentNow = useCallback(
    async (docToSave: AnnotationDocument) => {
      if (!ownerId) {
        return;
      }
      const payload = serializeDocumentToPayload(docToSave);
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
    (nextDoc: AnnotationDocument) => {
      dirtyDocRef.current = nextDoc;
      setSaveStatus('saving');

      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }

      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null;
        const snapshot = dirtyDocRef.current;
        dirtyDocRef.current = null;
        if (snapshot) {
          void persistDocumentNow(snapshot);
        }
      }, SAVE_DEBOUNCE_MS);
    },
    [persistDocumentNow],
  );

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }

      const unsavedDoc = dirtyDocRef.current;
      if (unsavedDoc && ownerId && !pendingPurgeRef.current) {
        dirtyDocRef.current = null;
        void annotationsRepository.saveStrokes({
          ownerId,
          imageId,
          payload: serializeDocumentToPayload(unsavedDoc),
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

      setHistory(createAnnotationHistory(loadedAnnotation?.strokes ?? null));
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
  // Mutação de documento com suporte a Desfazer / Refazer
  // ---------------------------------------------------------------------------

  const applyCommittedChange = useCallback(
    (updater: (doc: AnnotationDocument) => AnnotationDocument) => {
      setHistory((prev) => {
        const next = commitDocumentChange(prev, updater);
        if (next !== prev) {
          scheduleDebouncedSave(next.present);
        }
        return next;
      });
    },
    [scheduleDebouncedSave],
  );

  const handleCommitStroke = useCallback(
    (stroke: AnnotationStroke) => {
      setHistory((prev) => {
        // Se o usuário desenhar em uma camada que estava oculta, torna-a visível automaticamente
        const targetLayerId = stroke.layerId ?? prev.present.activeLayerId;
        const baseState = prev.present.layers.some(
          (l) => l.id === targetLayerId && !l.visible,
        )
          ? updateDocumentSelectionOnly(prev, (doc) => ({
              ...doc,
              layers: doc.layers.map((l) =>
                l.id === targetLayerId ? { ...l, visible: true } : l,
              ),
            }))
          : prev;

        const next = appendStrokeToHistory(baseState, stroke);
        if (next !== prev) {
          scheduleDebouncedSave(next.present);
        }
        return next;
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
  // Operações de Camadas (Layers)
  // ---------------------------------------------------------------------------

  const handleSelectLayer = useCallback(
    (layerId: string) => {
      setHistory((prev) => {
        if (prev.present.activeLayerId === layerId) {
          return prev;
        }
        const next = updateDocumentSelectionOnly(prev, (doc) => ({
          ...doc,
          activeLayerId: layerId,
        }));
        scheduleDebouncedSave(next.present);
        return next;
      });
    },
    [scheduleDebouncedSave],
  );

  const handleAddLayer = useCallback(() => {
    applyCommittedChange((doc) => {
      const newLayer = {
        id: generateUuid(),
        name: `Camada ${doc.layers.length + 1}`,
        visible: true,
        opacity: 1,
      };
      return {
        ...doc,
        layers: [...doc.layers, newLayer],
        activeLayerId: newLayer.id,
      };
    });
  }, [applyCommittedChange]);

  const handleToggleLayerVisibility = useCallback(
    (layerId: string) => {
      applyCommittedChange((doc) => ({
        ...doc,
        layers: doc.layers.map((layer) =>
          layer.id === layerId ? { ...layer, visible: !layer.visible } : layer,
        ),
      }));
    },
    [applyCommittedChange],
  );

  const handleChangeLayerOpacity = useCallback(
    (layerId: string, opacity: number) => {
      const clamped = Math.max(0, Math.min(1, Number(opacity.toFixed(2))));
      applyCommittedChange((doc) => ({
        ...doc,
        layers: doc.layers.map((layer) =>
          layer.id === layerId ? { ...layer, opacity: clamped } : layer,
        ),
      }));
    },
    [applyCommittedChange],
  );

  const handleRenameLayer = useCallback(
    (layerId: string, newName: string) => {
      applyCommittedChange((doc) => ({
        ...doc,
        layers: doc.layers.map((layer) =>
          layer.id === layerId ? { ...layer, name: newName } : layer,
        ),
      }));
    },
    [applyCommittedChange],
  );

  const handleMoveLayerOrder = useCallback(
    (layerId: string, direction: 'up' | 'down') => {
      applyCommittedChange((doc) => {
        const index = doc.layers.findIndex((l) => l.id === layerId);
        if (index < 0) {
          return doc;
        }
        // Em `doc.layers`, índice 0 = fundo e último índice = topo visual
        const swapWith = direction === 'up' ? index + 1 : index - 1;
        if (swapWith < 0 || swapWith >= doc.layers.length) {
          return doc;
        }
        const reordered = [...doc.layers];
        const current = reordered[index]!;
        reordered[index] = reordered[swapWith]!;
        reordered[swapWith] = current;
        return {
          ...doc,
          layers: reordered,
        };
      });
    },
    [applyCommittedChange],
  );

  const handleDeleteLayer = useCallback(
    (layerId: string) => {
      applyCommittedChange((doc) => {
        if (doc.layers.length <= 1) {
          return doc;
        }
        const remainingLayers = doc.layers.filter((l) => l.id !== layerId);
        const nextActiveId =
          doc.activeLayerId === layerId
            ? remainingLayers[remainingLayers.length - 1]!.id
            : doc.activeLayerId;

        return {
          layers: remainingLayers,
          activeLayerId: nextActiveId,
          strokes: doc.strokes.filter((s) => s.layerId !== layerId),
          textItems: doc.textItems.filter((t) => t.layerId !== layerId),
          postItItems: doc.postItItems.filter((p) => p.layerId !== layerId),
        };
      });
    },
    [applyCommittedChange],
  );

  // ---------------------------------------------------------------------------
  // Operações de Textos Editáveis (Título 1/2/3/Texto, Fonte, Cor, Fundo)
  // ---------------------------------------------------------------------------

  const handleSaveTextDraft = useCallback(
    (draft: TextItemDraft) => {
      const editing = textModalState.existingItem;
      const coords = textModalState.coords;

      applyCommittedChange((doc) => {
        if (editing) {
          return {
            ...doc,
            textItems: doc.textItems.map((item) =>
              item.id === editing.id ? { ...item, ...draft } : item,
            ),
          };
        }

        const newItem: AnnotationTextItem = {
          id: generateUuid(),
          layerId: doc.activeLayerId,
          x: Math.round((coords?.x ?? 40) * 100) / 100,
          y: Math.round((coords?.y ?? 40) * 100) / 100,
          ...draft,
        };
        return {
          ...doc,
          layers: doc.layers.map((l) =>
            l.id === doc.activeLayerId ? { ...l, visible: true } : l,
          ),
          textItems: [...doc.textItems, newItem],
        };
      });
    },
    [applyCommittedChange, textModalState.coords, textModalState.existingItem],
  );

  const handleDeleteTextItem = useCallback(
    (id: string) => {
      applyCommittedChange((doc) => ({
        ...doc,
        textItems: doc.textItems.filter((item) => item.id !== id),
      }));
    },
    [applyCommittedChange],
  );

  const handleMoveTextItem = useCallback(
    (id: string, nextX: number, nextY: number) => {
      applyCommittedChange((doc) => ({
        ...doc,
        textItems: doc.textItems.map((item) =>
          item.id === id
            ? {
                ...item,
                x: Math.round(nextX * 100) / 100,
                y: Math.round(nextY * 100) / 100,
              }
            : item,
        ),
      }));
    },
    [applyCommittedChange],
  );

  // ---------------------------------------------------------------------------
  // Operações de Post-its / Stickers
  // ---------------------------------------------------------------------------

  const handleSavePostItDraft = useCallback(
    (draft: PostItDraft) => {
      const editing = postItModalState.existingItem;
      const coords = postItModalState.coords;

      applyCommittedChange((doc) => {
        if (editing) {
          return {
            ...doc,
            postItItems: doc.postItItems.map((item) =>
              item.id === editing.id ? { ...item, ...draft } : item,
            ),
          };
        }

        const newItem: AnnotationPostItItem = {
          id: generateUuid(),
          layerId: doc.activeLayerId,
          x: Math.round((coords?.x ?? 40) * 100) / 100,
          y: Math.round((coords?.y ?? 40) * 100) / 100,
          collapsed: false,
          ...draft,
        };
        return {
          ...doc,
          layers: doc.layers.map((l) =>
            l.id === doc.activeLayerId ? { ...l, visible: true } : l,
          ),
          postItItems: [...doc.postItItems, newItem],
        };
      });
    },
    [
      applyCommittedChange,
      postItModalState.coords,
      postItModalState.existingItem,
    ],
  );

  const handleDeletePostItItem = useCallback(
    (id: string) => {
      applyCommittedChange((doc) => ({
        ...doc,
        postItItems: doc.postItItems.filter((item) => item.id !== id),
      }));
    },
    [applyCommittedChange],
  );

  const handleMovePostItItem = useCallback(
    (id: string, nextX: number, nextY: number) => {
      applyCommittedChange((doc) => ({
        ...doc,
        postItItems: doc.postItItems.map((item) =>
          item.id === id
            ? {
                ...item,
                x: Math.round(nextX * 100) / 100,
                y: Math.round(nextY * 100) / 100,
              }
            : item,
        ),
      }));
    },
    [applyCommittedChange],
  );

  const handleTogglePostItCollapsed = useCallback(
    (id: string) => {
      applyCommittedChange((doc) => ({
        ...doc,
        postItItems: doc.postItItems.map((item) =>
          item.id === id ? { ...item, collapsed: !item.collapsed } : item,
        ),
      }));
    },
    [applyCommittedChange],
  );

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
      dirtyDocRef.current = null;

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
        <ActivityIndicator size="large" color="#1D4ED8" />
        <Text style={styles.loadingText}>Carregando anotação...</Text>
      </View>
    );
  }

  if (!image) {
    return (
      <View style={styles.centered}>
        <Ionicons name="image-outline" size={44} color="#64748B" />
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
  const doc = history.present;
  const activeLayer =
    doc.layers.find((l) => l.id === doc.activeLayerId) ?? doc.layers[0];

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
      {/* Barra superior clara unificada com o restante do aplicativo */}
      <View style={styles.topMetaBar}>
        <Pressable
          accessibilityRole="button"
          onPress={() => setIsActionsOpen(true)}
          onLongPress={() => setIsActionsOpen(true)}
          style={styles.metaTextWrap}
        >
          <Ionicons name="time-outline" size={15} color="#64748B" />
          <Text numberOfLines={1} style={styles.metaText}>
            {formatLastModifiedLabel(image.effectiveUpdatedAt, now)}
            {saveBadgeLabel ? ` · ${saveBadgeLabel}` : ''}
          </Text>
        </Pressable>

        <View style={styles.topRightActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Gerenciar camadas"
            onPress={() => setIsLayersOpen(true)}
            style={({ pressed }) => [
              styles.activeLayerChip,
              pressed ? styles.headerBtnPressed : null,
            ]}
          >
            <Ionicons name="layers-outline" size={15} color="#1D4ED8" />
            <Text numberOfLines={1} style={styles.activeLayerChipText}>
              {activeLayer?.name ?? 'Camada 1'}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Abrir Configurações (Traço suave)"
            onPress={() => {
              router.push('/settings');
            }}
            style={({ pressed }) => [
              styles.iconHeaderButton,
              smoothStrokeEnabled ? styles.iconHeaderButtonActive : null,
              pressed ? styles.headerBtnPressed : null,
            ]}
          >
            <Ionicons
              name={smoothStrokeEnabled ? 'brush' : 'settings-outline'}
              size={19}
              color={smoothStrokeEnabled ? '#1D4ED8' : '#334155'}
            />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Detalhes e opções da imagem"
            onPress={() => setIsActionsOpen(true)}
            style={({ pressed }) => [
              styles.optionsButton,
              pressed ? styles.headerBtnPressed : null,
            ]}
          >
            <Ionicons name="ellipsis-horizontal" size={20} color="#334155" />
          </Pressable>
        </View>
      </View>

      {errorMessage ? (
        <View accessibilityRole="alert" style={styles.errorBox}>
          <Text style={styles.errorText}>{errorMessage}</Text>
        </View>
      ) : null}

      {/* Mesa de desenho clara Skia: imagem original intacta + camadas isoladas + textos + post-its */}
      <View style={styles.canvasArea}>
        {displayUri ? (
          <SkiaStageHost
            imageUri={displayUri}
            imageWidth={image.width}
            imageHeight={image.height}
            layers={doc.layers}
            activeLayerId={doc.activeLayerId}
            strokes={doc.strokes}
            textItems={doc.textItems}
            postItItems={doc.postItItems}
            activeTool={activeTool}
            brushSettings={activeBrushSettings}
            smoothStrokeEnabled={smoothStrokeEnabled}
            onCommitStroke={handleCommitStroke}
            onRequestAddTextAt={(imageX, imageY) => {
              setTextModalState({
                visible: true,
                coords: { x: imageX, y: imageY },
                existingItem: null,
              });
            }}
            onRequestEditText={(item) => {
              setTextModalState({
                visible: true,
                coords: null,
                existingItem: item,
              });
            }}
            onMoveTextItem={handleMoveTextItem}
            onRequestAddPostItAt={(imageX, imageY) => {
              setPostItModalState({
                visible: true,
                coords: { x: imageX, y: imageY },
                existingItem: null,
              });
            }}
            onRequestEditPostIt={(item) => {
              setPostItModalState({
                visible: true,
                coords: null,
                existingItem: item,
              });
            }}
            onMovePostItItem={handleMovePostItItem}
            onTogglePostItCollapsed={handleTogglePostItCollapsed}
          />
        ) : (
          <View style={styles.centered}>
            <Text style={styles.loadingText}>
              Arquivo de imagem indisponível.
            </Text>
          </View>
        )}
      </View>

      {/* Barra inferior de ferramentas Sketchbook */}
      <DrawingToolbar
        activeTool={activeTool}
        brushSettings={activeBrushSettings}
        layerCount={doc.layers.length}
        activeLayerName={activeLayer?.name ?? 'Camada 1'}
        canUndo={history.undoStack.length > 0}
        canRedo={history.redoStack.length > 0}
        onSelectTool={handleSelectTool}
        onUpdateBrush={handleUpdateBrush}
        onOpenColorMatrix={() => setIsColorMatrixOpen(true)}
        onOpenLayers={() => setIsLayersOpen(true)}
        onUndo={handleUndo}
        onRedo={handleRedo}
      />

      {/* Modal de Matriz e Escala de Cores do Pincel */}
      <ColorMatrixPickerModal
        visible={isColorMatrixOpen}
        title="Cor do pincel"
        initialColor={activeBrushSettings.color}
        onClose={() => setIsColorMatrixOpen(false)}
        onSelectColor={(color) => {
          handleUpdateBrush({ color });
        }}
      />

      {/* Modal de Camadas (Layers) com Opacidade Individual */}
      <LayersPanelModal
        visible={isLayersOpen}
        layers={doc.layers}
        activeLayerId={doc.activeLayerId}
        onClose={() => setIsLayersOpen(false)}
        onSelectLayer={handleSelectLayer}
        onAddLayer={handleAddLayer}
        onToggleVisibility={handleToggleLayerVisibility}
        onChangeLayerOpacity={handleChangeLayerOpacity}
        onRenameLayer={handleRenameLayer}
        onMoveLayerOrder={handleMoveLayerOrder}
        onDeleteLayer={handleDeleteLayer}
      />

      {/* Modal de Texto Editável (Título 1/2/3/Texto, Fonte, Tamanho, Cor e Fundo) */}
      <TextItemEditorModal
        visible={textModalState.visible}
        existingItem={textModalState.existingItem}
        onClose={() =>
          setTextModalState({
            visible: false,
            coords: null,
            existingItem: null,
          })
        }
        onSave={handleSaveTextDraft}
        onDelete={handleDeleteTextItem}
      />

      {/* Modal de Post-it / Sticker Editável */}
      <PostItEditorModal
        visible={postItModalState.visible}
        existingItem={postItModalState.existingItem}
        onClose={() =>
          setPostItModalState({
            visible: false,
            coords: null,
            existingItem: null,
          })
        }
        onSave={handleSavePostItDraft}
        onDelete={handleDeletePostItItem}
      />

      {/* Modais de Gestão da Imagem */}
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
    backgroundColor: '#F8FAFC',
  },
  centered: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 14,
  },
  loadingText: {
    fontSize: 15,
    color: '#475569',
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
  },
  topMetaBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 7,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    gap: 10,
  },
  metaTextWrap: {
    flex: 1,
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metaText: {
    fontSize: 13,
    color: '#475569',
    fontWeight: '500',
  },
  topRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  activeLayerChip: {
    maxWidth: 130,
    minHeight: 40,
    paddingHorizontal: 10,
    borderRadius: 11,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  activeLayerChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  iconHeaderButton: {
    width: 42,
    height: 42,
    borderRadius: 11,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconHeaderButtonActive: {
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
  },
  optionsButton: {
    width: 42,
    height: 42,
    borderRadius: 11,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerBtnPressed: {
    backgroundColor: '#E2E8F0',
  },
  errorBox: {
    margin: 12,
    backgroundColor: '#FEF2F2',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FECACA',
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
