import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  type LayoutChangeEvent,
  Platform,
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
  isBrushOnlyTool,
  isBrushOrEraserTool,
} from '@/features/annotations/components/drawing-toolbar';
import { LayersPanelModal } from '@/features/annotations/components/layers-panel-modal';
import { OverlayInspectorBar } from '@/features/annotations/components/overlay-inspector-bar';
import { SkiaStageHost } from '@/features/annotations/components/skia-stage-host';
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
  type BrushOnlyTool,
  type BrushSettings,
  type BrushSettingsMap,
  DEFAULT_BRUSH_SETTINGS,
  type EditorTool,
  type SelectedOverlayRef,
  TEXT_PRESET_CONFIG,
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
import { SettingsPopover } from '@/features/settings/components/settings-popover';
import { usePreferences } from '@/features/settings/preferences-context';
import { SyncStatusBadge } from '@/features/sync/components/sync-status-badge';
import { useSync } from '@/features/sync/sync-context';
import { PrimaryButton } from '@/shared/ui/primary-button';
import { generateUuid } from '@/shared/utils/uuid';

export interface ImageViewerScreenProps {
  imageId: string;
}

const SAVE_DEBOUNCE_MS = 450;

function computeNextMaxZIndex(doc: AnnotationDocument): number {
  let maxZ = 0;
  for (const t of doc.textItems) {
    if (typeof t.zIndex === 'number' && t.zIndex > maxZ) {
      maxZ = t.zIndex;
    }
  }
  for (const p of doc.postItItems) {
    if (typeof p.zIndex === 'number' && p.zIndex > maxZ) {
      maxZ = p.zIndex;
    }
  }
  return maxZ + 1;
}

export function ImageViewerScreen({ imageId }: ImageViewerScreenProps) {
  const router = useRouter();
  const navigation = useNavigation();
  const { user } = useAuth();
  const { subscribeToRemoteUpdates } = useSync();
  const {
    smoothStrokeEnabled,
    colors,
    toolbarDockEdge,
    toolbarItemOrder,
    setToolbarDockEdge,
    setToolbarItemOrder,
  } = usePreferences();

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

  const [workspaceSize, setWorkspaceSize] = useState<{
    width: number;
    height: number;
  }>({ width: 0, height: 0 });

  // Ferramentas Sketchbook: botão único de pincéis + borracha + textos + post-its
  const [activeTool, setActiveTool] = useState<EditorTool>('pen');
  const [activeBrushTool, setActiveBrushTool] = useState<BrushOnlyTool>('pen');
  const [brushMap, setBrushMap] = useState<BrushSettingsMap>(() => ({
    pen: { ...DEFAULT_BRUSH_SETTINGS.pen },
    pencil: { ...DEFAULT_BRUSH_SETTINGS.pencil },
    brush: { ...DEFAULT_BRUSH_SETTINGS.brush },
    highlighter: { ...DEFAULT_BRUSH_SETTINGS.highlighter },
    eraser: { ...DEFAULT_BRUSH_SETTINGS.eraser },
  }));

  // Seleção inline de Textos e Post-its (sem modais centrais bloqueando a foto!)
  const [selectedOverlay, setSelectedOverlay] =
    useState<SelectedOverlayRef | null>(null);
  const [inlineEditingId, setInlineEditingId] = useState<string | null>(null);

  // Seletor de cores ancorado à borda (serve tanto para pincéis quanto para textos e post-its)
  const [colorPickerRequest, setColorPickerRequest] = useState<{
    visible: boolean;
    title: string;
    initialColor: string;
    allowTransparent: boolean;
    onPick: ((color: string) => void) | null;
  }>({
    visible: false,
    title: 'Escolher cor',
    initialColor: '#1D4ED8',
    allowTransparent: false,
    onPick: null,
  });

  const [isLayersOpen, setIsLayersOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  // Modais de gestão do arquivo de imagem (Renomear, Mover, Excluir)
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
    : activeBrushTool;
  const activeBrushSettings = brushMap[currentStrokeTool];

  const handleSelectTool = useCallback((tool: EditorTool) => {
    setActiveTool(tool);
    if (isBrushOnlyTool(tool)) {
      setActiveBrushTool(tool);
    }
    if (isBrushOrEraserTool(tool)) {
      setSelectedOverlay(null);
      setInlineEditingId(null);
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
  // Persistência automática (Debounce 450 ms + Flush ao desmontar)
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

  // Se o PULL em segundo plano trouxer atualização remota e não houver traço local pendente de debounce, atualiza
  useEffect(() => {
    return subscribeToRemoteUpdates(() => {
      if (!dirtyDocRef.current) {
        void loadInitialData();
      }
    });
  }, [loadInitialData, subscribeToRemoteUpdates]);

  // ---------------------------------------------------------------------------
  // Histórico Desfazer / Refazer + Mutações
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
    setInlineEditingId(null);
    setHistory((prev) => {
      const next = undoAnnotationHistory(prev);
      if (next !== prev) {
        scheduleDebouncedSave(next.present);
      }
      return next;
    });
  }, [scheduleDebouncedSave]);

  const handleRedo = useCallback(() => {
    setInlineEditingId(null);
    setHistory((prev) => {
      const next = redoAnnotationHistory(prev);
      if (next !== prev) {
        scheduleDebouncedSave(next.present);
      }
      return next;
    });
  }, [scheduleDebouncedSave]);

  // ---------------------------------------------------------------------------
  // Camadas (Layers)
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
  // Textos e Post-its Inline (Criação direta na foto, Redimensionamento e Ordem Z)
  // ---------------------------------------------------------------------------

  const handleCreateTextAt = useCallback(
    (imageX: number, imageY: number) => {
      const id = generateUuid();
      applyCommittedChange((doc) => {
        const newItem: AnnotationTextItem = {
          id,
          layerId: doc.activeLayerId,
          x: Math.round(imageX * 100) / 100,
          y: Math.round(imageY * 100) / 100,
          width: 360,
          zIndex: computeNextMaxZIndex(doc),
          content: 'Inserir um título',
          preset: 'title2',
          fontFamily: 'sans',
          fontSize: TEXT_PRESET_CONFIG.title2.defaultSize,
          textColor: '#0F172A',
          backgroundColor: 'transparent',
        };
        return {
          ...doc,
          layers: doc.layers.map((l) =>
            l.id === doc.activeLayerId ? { ...l, visible: true } : l,
          ),
          textItems: [...doc.textItems, newItem],
        };
      });
      setSelectedOverlay({ kind: 'text', id });
      setInlineEditingId(id);
    },
    [applyCommittedChange],
  );

  const handleUpdateTextItem = useCallback(
    (id: string, patch: Partial<Omit<AnnotationTextItem, 'id'>>) => {
      applyCommittedChange((doc) => ({
        ...doc,
        textItems: doc.textItems.map((item) =>
          item.id === id ? { ...item, ...patch } : item,
        ),
      }));
    },
    [applyCommittedChange],
  );

  const handleCreatePostItAt = useCallback(
    (imageX: number, imageY: number) => {
      const id = generateUuid();
      applyCommittedChange((doc) => {
        const newItem: AnnotationPostItItem = {
          id,
          layerId: doc.activeLayerId,
          x: Math.round(imageX * 100) / 100,
          y: Math.round(imageY * 100) / 100,
          width: 260,
          height: 165,
          opacity: 0.96,
          zIndex: computeNextMaxZIndex(doc),
          title: 'Post-it',
          content: '',
          paperColor: '#FEF08A',
          textColor: '#1E293B',
          fontSize: 18,
          collapsed: false,
        };
        return {
          ...doc,
          layers: doc.layers.map((l) =>
            l.id === doc.activeLayerId ? { ...l, visible: true } : l,
          ),
          postItItems: [...doc.postItItems, newItem],
        };
      });
      setSelectedOverlay({ kind: 'postit', id });
      setInlineEditingId(id);
    },
    [applyCommittedChange],
  );

  const handleUpdatePostItItem = useCallback(
    (id: string, patch: Partial<Omit<AnnotationPostItItem, 'id'>>) => {
      applyCommittedChange((doc) => ({
        ...doc,
        postItItems: doc.postItItems.map((item) =>
          item.id === id ? { ...item, ...patch } : item,
        ),
      }));
    },
    [applyCommittedChange],
  );

  const handleReorderOverlayZ = useCallback(
    (target: SelectedOverlayRef, direction: 'forward' | 'backward') => {
      applyCommittedChange((doc) => {
        type ZRef = { kind: 'text' | 'postit'; id: string; z: number };
        const combined: ZRef[] = [
          ...doc.textItems.map((t, i) => ({
            kind: 'text' as const,
            id: t.id,
            z: t.zIndex ?? i + 1,
          })),
          ...doc.postItItems.map((p, i) => ({
            kind: 'postit' as const,
            id: p.id,
            z: p.zIndex ?? doc.textItems.length + i + 1,
          })),
        ].sort((a, b) => a.z - b.z);

        const idx = combined.findIndex(
          (e) => e.kind === target.kind && e.id === target.id,
        );
        if (idx < 0) {
          return doc;
        }
        const swapIdx = direction === 'forward' ? idx + 1 : idx - 1;
        if (swapIdx < 0 || swapIdx >= combined.length) {
          return doc;
        }
        const temp = combined[idx]!;
        combined[idx] = combined[swapIdx]!;
        combined[swapIdx] = temp;

        const zMap = new Map<string, number>();
        combined.forEach((entry, rank) => {
          zMap.set(`${entry.kind}:${entry.id}`, rank + 1);
        });

        return {
          ...doc,
          textItems: doc.textItems.map((t) => ({
            ...t,
            zIndex: zMap.get(`text:${t.id}`) ?? t.zIndex,
          })),
          postItItems: doc.postItItems.map((p) => ({
            ...p,
            zIndex: zMap.get(`postit:${p.id}`) ?? p.zIndex,
          })),
        };
      });
    },
    [applyCommittedChange],
  );

  const handleDuplicateOverlay = useCallback(
    (target: SelectedOverlayRef) => {
      const cloneId = generateUuid();
      applyCommittedChange((doc) => {
        const nextZ = computeNextMaxZIndex(doc);
        if (target.kind === 'text') {
          const src = doc.textItems.find((t) => t.id === target.id);
          if (!src) {
            return doc;
          }
          return {
            ...doc,
            textItems: [
              ...doc.textItems,
              {
                ...src,
                id: cloneId,
                x: src.x + 28,
                y: src.y + 28,
                zIndex: nextZ,
              },
            ],
          };
        }
        const src = doc.postItItems.find((p) => p.id === target.id);
        if (!src) {
          return doc;
        }
        return {
          ...doc,
          postItItems: [
            ...doc.postItItems,
            {
              ...src,
              id: cloneId,
              x: src.x + 28,
              y: src.y + 28,
              zIndex: nextZ,
            },
          ],
        };
      });
      setSelectedOverlay({ kind: target.kind, id: cloneId });
      setInlineEditingId(null);
    },
    [applyCommittedChange],
  );

  const handleDeleteOverlay = useCallback(
    (target: SelectedOverlayRef) => {
      applyCommittedChange((doc) => {
        if (target.kind === 'text') {
          return {
            ...doc,
            textItems: doc.textItems.filter((t) => t.id !== target.id),
          };
        }
        return {
          ...doc,
          postItItems: doc.postItItems.filter((p) => p.id !== target.id),
        };
      });
      setSelectedOverlay((prev) =>
        prev && prev.kind === target.kind && prev.id === target.id
          ? null
          : prev,
      );
      setInlineEditingId((prev) => (prev === target.id ? null : prev));
    },
    [applyCommittedChange],
  );

  // ---------------------------------------------------------------------------
  // Item 2: Atalhos de teclado (Ctrl+Z, Ctrl+Y / Ctrl+Shift+Z, Delete, Escape)
  // ---------------------------------------------------------------------------
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') {
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const isTypingInField =
        tag === 'input' ||
        tag === 'textarea' ||
        Boolean(target?.isContentEditable);

      if (e.key === 'Escape') {
        if (inlineEditingId) {
          setInlineEditingId(null);
        } else if (selectedOverlay) {
          setSelectedOverlay(null);
        }
        return;
      }

      // Enquanto o usuário digita dentro de uma caixa de texto, deixa o navegador tratar Ctrl+Z/Backspace normalmente
      if (isTypingInField) {
        return;
      }

      const hasCmdOrCtrl = e.ctrlKey || e.metaKey;
      const keyLower = e.key.toLowerCase();

      if (hasCmdOrCtrl && !e.shiftKey && keyLower === 'z') {
        e.preventDefault();
        handleUndo();
        return;
      }

      if (
        hasCmdOrCtrl &&
        (keyLower === 'y' || (e.shiftKey && keyLower === 'z'))
      ) {
        e.preventDefault();
        handleRedo();
        return;
      }

      if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        selectedOverlay &&
        !inlineEditingId
      ) {
        e.preventDefault();
        handleDeleteOverlay(selectedOverlay);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [
    handleDeleteOverlay,
    handleRedo,
    handleUndo,
    inlineEditingId,
    selectedOverlay,
  ]);

  // ---------------------------------------------------------------------------
  // Item 7 & 8: Cabeçalho limpo e vivo SEM "Última alteração" dentro do editor!
  // ---------------------------------------------------------------------------
  const doc = history.present;
  const activeLayer =
    doc.layers.find((l) => l.id === doc.activeLayerId) ?? doc.layers[0];

  useEffect(() => {
    if (!image) {
      return;
    }
    const savePillText =
      saveStatus === 'saving'
        ? 'Salvando...'
        : saveStatus === 'saved'
          ? 'Salvo'
          : saveStatus === 'error'
            ? 'Erro'
            : null;

    navigation.setOptions({
      title: image.name,
      headerRight: () => (
        <View style={styles.headerRightRow}>
          <SyncStatusBadge compact />

          {savePillText ? (
            <View
              style={[
                styles.saveStatusPill,
                {
                  backgroundColor:
                    saveStatus === 'error'
                      ? colors.dangerBg
                      : colors.accentSoft,
                },
              ]}
            >
              <Ionicons
                name={
                  saveStatus === 'saving'
                    ? 'sync-outline'
                    : saveStatus === 'error'
                      ? 'alert-circle-outline'
                      : 'checkmark-circle-outline'
                }
                size={13}
                color={
                  saveStatus === 'error' ? colors.dangerText : colors.accentText
                }
              />
              <Text
                style={[
                  styles.saveStatusText,
                  {
                    color:
                      saveStatus === 'error'
                        ? colors.dangerText
                        : colors.accentText,
                  },
                ]}
              >
                {savePillText}
              </Text>
            </View>
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Gerenciar camadas"
            onPress={() => setIsLayersOpen(true)}
            style={({ pressed }) => [
              styles.headerLayerPill,
              {
                backgroundColor: colors.accentSoft,
                borderColor: colors.accentBorder,
              },
              pressed ? styles.headerPillPressed : null,
            ]}
          >
            <Ionicons
              name="layers-outline"
              size={14}
              color={colors.accentText}
            />
            <Text
              numberOfLines={1}
              style={[
                styles.headerLayerPillText,
                { color: colors.accentText },
              ]}
            >
              {activeLayer?.name ?? 'Camada 1'}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Configurações (Tema e Traço suave)"
            onPress={() => setIsSettingsOpen((prev) => !prev)}
            style={({ pressed }) => [
              styles.headerRoundBtn,
              {
                backgroundColor:
                  smoothStrokeEnabled || isSettingsOpen
                    ? colors.accentSoft
                    : colors.bgInput,
                borderColor:
                  smoothStrokeEnabled || isSettingsOpen
                    ? colors.accentBorder
                    : colors.border,
              },
              pressed ? styles.headerPillPressed : null,
            ]}
          >
            <Ionicons
              name={smoothStrokeEnabled ? 'sparkles' : 'settings-outline'}
              size={17}
              color={
                smoothStrokeEnabled ? colors.accentText : colors.textSecondary
              }
            />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Opções da imagem"
            onPress={() => setIsActionsOpen(true)}
            style={({ pressed }) => [
              styles.headerRoundBtn,
              {
                backgroundColor: colors.bgInput,
                borderColor: colors.border,
              },
              pressed ? styles.headerPillPressed : null,
            ]}
          >
            <Ionicons
              name="ellipsis-horizontal"
              size={18}
              color={colors.textSecondary}
            />
          </Pressable>
        </View>
      ),
    });
  }, [
    activeLayer?.name,
    colors,
    image,
    isSettingsOpen,
    navigation,
    saveStatus,
    smoothStrokeEnabled,
  ]);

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

  const handleWorkspaceLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setWorkspaceSize({ width, height });
    }
  };

  if (isLoading) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.bgScreen }]}>
        <ActivityIndicator size="large" color={colors.accent} />
        <Text style={[styles.loadingText, { color: colors.textMuted }]}>
          Abrindo estúdio de anotação...
        </Text>
      </View>
    );
  }

  if (!image) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.bgScreen }]}>
        <Ionicons name="image-outline" size={44} color={colors.textMuted} />
        <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
          Imagem não encontrada
        </Text>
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

  const selectedTextObject =
    selectedOverlay?.kind === 'text'
      ? (doc.textItems.find((t) => t.id === selectedOverlay.id) ?? null)
      : null;

  const selectedPostItObject =
    selectedOverlay?.kind === 'postit'
      ? (doc.postItItems.find((p) => p.id === selectedOverlay.id) ?? null)
      : null;

  return (
    <View
      onLayout={handleWorkspaceLayout}
      style={[styles.screen, { backgroundColor: colors.bgStudio }]}
    >
      {errorMessage ? (
        <View
          accessibilityRole="alert"
          style={[
            styles.errorFloatingBanner,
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

      {/* Área de estudo 100% livre com barras flutuantes nas extremidades */}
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
            toolbarDockEdge={toolbarDockEdge}
            selectedOverlay={selectedOverlay}
            inlineEditingId={inlineEditingId}
            onSelectOverlay={setSelectedOverlay}
            onSetInlineEditingId={setInlineEditingId}
            onCommitStroke={handleCommitStroke}
            onCreateTextAt={handleCreateTextAt}
            onUpdateTextItem={handleUpdateTextItem}
            onCreatePostItAt={handleCreatePostItAt}
            onUpdatePostItItem={handleUpdatePostItItem}
            onReorderOverlayZ={handleReorderOverlayZ}
            onDuplicateOverlay={handleDuplicateOverlay}
            onDeleteOverlay={handleDeleteOverlay}
          />
        ) : (
          <View style={[styles.centered, { backgroundColor: colors.bgStudio }]}>
            <Text style={[styles.loadingText, { color: colors.textMuted }]}>
              Arquivo de imagem indisponível.
            </Text>
          </View>
        )}

        {/* Barra flutuante isolada de formatação de Texto / Post-it (estilo Canva, sem tampar a foto) */}
        <OverlayInspectorBar
          dockEdge={toolbarDockEdge}
          selectedText={selectedTextObject}
          selectedPostIt={selectedPostItObject}
          onUpdateText={(patch) => {
            if (selectedTextObject) {
              handleUpdateTextItem(selectedTextObject.id, patch);
            }
          }}
          onUpdatePostIt={(patch) => {
            if (selectedPostItObject) {
              handleUpdatePostItItem(selectedPostItObject.id, patch);
            }
          }}
          onOpenColorPicker={({
            title,
            initialColor,
            allowTransparent = false,
            onPick,
          }) => {
            setColorPickerRequest({
              visible: true,
              title,
              initialColor,
              allowTransparent,
              onPick,
            });
          }}
          onBringForward={() => {
            if (selectedOverlay) {
              handleReorderOverlayZ(selectedOverlay, 'forward');
            }
          }}
          onSendBackward={() => {
            if (selectedOverlay) {
              handleReorderOverlayZ(selectedOverlay, 'backward');
            }
          }}
          onDelete={() => {
            if (selectedOverlay) {
              handleDeleteOverlay(selectedOverlay);
            }
          }}
          onCloseSelection={() => {
            setSelectedOverlay(null);
            setInlineEditingId(null);
          }}
        />

        {/* Dock flutuante nas 4 extremidades com botão único de pincéis e ícones reordenáveis */}
        <DrawingToolbar
          activeTool={activeTool}
          activeBrushTool={activeBrushTool}
          brushSettings={activeBrushSettings}
          layerCount={doc.layers.length}
          activeLayerName={activeLayer?.name ?? 'Camada 1'}
          canUndo={history.undoStack.length > 0}
          canRedo={history.redoStack.length > 0}
          dockEdge={toolbarDockEdge}
          itemOrder={toolbarItemOrder}
          containerWidth={workspaceSize.width}
          containerHeight={workspaceSize.height}
          onSelectTool={handleSelectTool}
          onUpdateBrush={handleUpdateBrush}
          onOpenColorMatrix={() => {
            setColorPickerRequest({
              visible: true,
              title: 'Cor do pincel',
              initialColor: activeBrushSettings.color,
              allowTransparent: false,
              onPick: (color) => handleUpdateBrush({ color }),
            });
          }}
          onOpenLayers={() => setIsLayersOpen(true)}
          onChangeDockEdge={(edge) => {
            void setToolbarDockEdge(edge);
          }}
          onReorderItems={(nextOrder) => {
            void setToolbarItemOrder(nextOrder);
          }}
          onUndo={handleUndo}
          onRedo={handleRedo}
        />
      </View>

      {/* Seletor de Matriz HSV ancorado à extremidade (sem escurecer o centro da imagem) */}
      <ColorMatrixPickerModal
        visible={colorPickerRequest.visible}
        title={colorPickerRequest.title}
        initialColor={colorPickerRequest.initialColor}
        allowTransparent={colorPickerRequest.allowTransparent}
        dockEdge={toolbarDockEdge}
        onClose={() =>
          setColorPickerRequest((prev) => ({
            ...prev,
            visible: false,
            onPick: null,
          }))
        }
        onSelectColor={(color) => {
          colorPickerRequest.onPick?.(color);
        }}
      />

      {/* Painel de Camadas ancorado à extremidade */}
      <LayersPanelModal
        visible={isLayersOpen}
        layers={doc.layers}
        activeLayerId={doc.activeLayerId}
        dockEdge={toolbarDockEdge}
        onClose={() => setIsLayersOpen(false)}
        onSelectLayer={handleSelectLayer}
        onAddLayer={handleAddLayer}
        onToggleVisibility={handleToggleLayerVisibility}
        onChangeLayerOpacity={handleChangeLayerOpacity}
        onRenameLayer={handleRenameLayer}
        onMoveLayerOrder={handleMoveLayerOrder}
        onDeleteLayer={handleDeleteLayer}
      />

      {/* Caixa suspensa minimalista de Configurações logo abaixo do botão no canto superior */}
      <SettingsPopover
        visible={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
      />

      {/* Modais de Gestão do Arquivo de Imagem */}
      <ImageActionsModal
        image={isActionsOpen ? image : null}
        hideTimestamps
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
    backgroundColor: '#EEF2F7',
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
    color: '#64748B',
    fontWeight: '500',
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
  },
  headerRightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginRight: 4,
  },
  saveStatusPill: {
    height: 30,
    paddingHorizontal: 9,
    borderRadius: 999,
    backgroundColor: '#EEF2FF',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  saveStatusPillError: {
    backgroundColor: '#FEF2F2',
  },
  saveStatusText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#4F46E5',
  },
  saveStatusTextError: {
    color: '#B91C1C',
  },
  headerLayerPill: {
    maxWidth: 124,
    height: 32,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: '#F5F3FF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  headerLayerPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#4F46E5',
  },
  headerRoundBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerRoundBtnActive: {
    backgroundColor: '#EEF2FF',
    borderColor: '#C7D2FE',
  },
  headerPillPressed: {
    opacity: 0.78,
  },
  errorFloatingBanner: {
    position: 'absolute',
    top: 12,
    left: 16,
    right: 16,
    zIndex: 90,
    backgroundColor: '#FEF2F2',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#FECACA',
    padding: 12,
  },
  errorText: {
    fontSize: 13,
    color: '#B91C1C',
    fontWeight: '600',
  },
  canvasArea: {
    flex: 1,
    position: 'relative',
  },
});
