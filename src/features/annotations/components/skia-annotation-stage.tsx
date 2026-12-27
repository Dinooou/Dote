import React, {
  memo,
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
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  BlurMask,
  Canvas,
  Group,
  Paint,
  Path,
  Rect,
  Image as SkiaImage,
  Skia,
  type SkPath,
  type SkPathBuilder,
  useImage,
} from '@shopify/react-native-skia';
import {
  GestureDetector,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
} from 'react-native-gesture-handler';
import type {
  AnnotationLayer,
  AnnotationPostItItem,
  AnnotationStroke,
  AnnotationTextItem,
  StrokePointTuple,
  StrokeTool,
} from '@/core/supabase/database.types';
import {
  type OverlayBoxGeometryPatch,
  ResizableOverlayBox,
} from '@/features/annotations/components/resizable-overlay-box';
import {
  buildRenderableStroke,
  clampCameraViewport,
  computeBlurSigmaForHardness,
  computeContainRect,
  imageToScreenPoint,
  normalizeStylusPressure,
  screenToImagePoint,
  zoomCameraAroundPoint,
} from '@/features/annotations/stroke-geometry';
import {
  type BrushSettings,
  type CameraViewportState,
  type EditorTool,
  FONT_FAMILY_OPTIONS,
  MAX_CAMERA_SCALE,
  MIN_CAMERA_SCALE,
  type RenderableStrokeDescriptor,
  type SelectedOverlayRef,
  TEXT_PRESET_CONFIG,
  type ToolbarDockEdge,
} from '@/features/annotations/types';
import { generateUuid } from '@/shared/utils/uuid';
import { usePreferences } from '@/features/settings/preferences-context';

export function isStrokeDrawingTool(tool: EditorTool): tool is StrokeTool {
  return (
    tool === 'pen' ||
    tool === 'pencil' ||
    tool === 'brush' ||
    tool === 'highlighter' ||
    tool === 'eraser'
  );
}

export interface SkiaAnnotationStageProps {
  imageUri: string;
  imageWidth: number;
  imageHeight: number;
  layers: readonly AnnotationLayer[];
  activeLayerId: string;
  strokes: readonly AnnotationStroke[];
  textItems: readonly AnnotationTextItem[];
  postItItems: readonly AnnotationPostItItem[];
  activeTool: EditorTool;
  brushSettings: BrushSettings;
  smoothStrokeEnabled: boolean;
  toolbarDockEdge: ToolbarDockEdge;
  selectedOverlay: SelectedOverlayRef | null;
  inlineEditingId: string | null;
  onSelectOverlay: (target: SelectedOverlayRef | null) => void;
  onSetInlineEditingId: (id: string | null) => void;
  onCommitStroke: (stroke: AnnotationStroke) => void;
  onCreateTextAt: (imageX: number, imageY: number) => void;
  onUpdateTextItem: (
    id: string,
    patch: Partial<Omit<AnnotationTextItem, 'id'>>,
  ) => void;
  onCreatePostItAt: (imageX: number, imageY: number) => void;
  onUpdatePostItItem: (
    id: string,
    patch: Partial<Omit<AnnotationPostItItem, 'id'>>,
  ) => void;
  onReorderOverlayZ: (
    target: SelectedOverlayRef,
    direction: 'forward' | 'backward',
  ) => void;
  onDuplicateOverlay: (target: SelectedOverlayRef) => void;
  onDeleteOverlay: (target: SelectedOverlayRef) => void;
}

const INITIAL_CAMERA: CameraViewportState = {
  scale: 1,
  translateX: 0,
  translateY: 0,
};

/**
 * Renderiza um único descritor vetorial no Skia aplicando `blendMode="dstOut"`
 * quando é borracha (apagando apenas onde ela passa dentro da camada) e
 * `<BlurMask>` quando a dureza do pincel é < 100%.
 */
const MemoizedStrokePath = memo(function MemoizedStrokePath({
  desc,
}: {
  desc: RenderableStrokeDescriptor;
}) {
  if (!desc.svgPath) {
    return null;
  }

  const blendMode = desc.isEraser ? 'dstOut' : 'srcOver';

  if (desc.mode === 'fill') {
    return (
      <Path
        path={desc.svgPath}
        color={desc.color}
        opacity={desc.opacity}
        blendMode={blendMode}
        style="fill"
      >
        {desc.blurSigma > 0 ? (
          <BlurMask blur={desc.blurSigma} style="normal" respectCTM />
        ) : null}
      </Path>
    );
  }

  return (
    <Path
      path={desc.svgPath}
      color={desc.color}
      opacity={desc.opacity}
      blendMode={blendMode}
      style="stroke"
      strokeWidth={desc.strokeWidth}
      strokeCap="round"
      strokeJoin="round"
    >
      {desc.blurSigma > 0 ? (
        <BlurMask blur={desc.blurSigma} style="normal" respectCTM />
      ) : null}
    </Path>
  );
});

const MemoizedFinishedStrokes = memo(function MemoizedFinishedStrokes({
  descriptors,
}: {
  descriptors: readonly RenderableStrokeDescriptor[];
}) {
  return (
    <>
      {descriptors.map((desc) => (
        <MemoizedStrokePath key={desc.id} desc={desc} />
      ))}
    </>
  );
});

interface LiveStrokeState {
  layerId: string;
  path: SkPath;
  color: string;
  width: number;
  opacity: number;
  blurSigma: number;
  isEraser: boolean;
}

type UnifiedOverlayEntry =
  | { kind: 'text'; zIndex: number; item: AnnotationTextItem }
  | { kind: 'postit'; zIndex: number; item: AnnotationPostItItem };

export default function SkiaAnnotationStage({
  imageUri,
  imageWidth,
  imageHeight,
  layers,
  activeLayerId,
  strokes,
  textItems,
  postItItems,
  activeTool,
  brushSettings,
  smoothStrokeEnabled,
  toolbarDockEdge,
  selectedOverlay,
  inlineEditingId,
  onSelectOverlay,
  onSetInlineEditingId,
  onCommitStroke,
  onCreateTextAt,
  onUpdateTextItem,
  onCreatePostItAt,
  onUpdatePostItItem,
  onReorderOverlayZ,
  onDuplicateOverlay,
  onDeleteOverlay,
}: SkiaAnnotationStageProps) {
  const { colors } = usePreferences();
  const skImage = useImage(imageUri);

  const [viewport, setViewport] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [camera, setCamera] = useState<CameraViewportState>(INITIAL_CAMERA);
  const cameraRef = useRef<CameraViewportState>(INITIAL_CAMERA);

  const [liveStroke, setLiveStroke] = useState<LiveStrokeState | null>(null);
  const workingPathBuilderRef = useRef<SkPathBuilder | null>(null);
  const draftPointsRef = useRef<StrokePointTuple[]>([]);
  const isDrawingActiveRef = useRef<boolean>(false);
  const isMultiTouchActiveRef = useRef<boolean>(false);
  const rafFrameRef = useRef<number | null>(null);

  const tapPlacementCandidateRef = useRef<{
    imageX: number;
    imageY: number;
    isInsideImage: boolean;
    startScreenX: number;
    startScreenY: number;
    movedTooFar: boolean;
  } | null>(null);

  const pinchBaseRef = useRef<{
    camera: CameraViewportState;
    focalX: number;
    focalY: number;
  } | null>(null);

  const twoFingerPanBaseRef = useRef<{
    translateX: number;
    translateY: number;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (rafFrameRef.current !== null) {
        cancelAnimationFrame(rafFrameRef.current);
      }
    };
  }, []);

  const updateCamera = useCallback((next: CameraViewportState) => {
    cameraRef.current = next;
    setCamera(next);
  }, []);

  const contain = useMemo(
    () =>
      computeContainRect(
        viewport.width,
        viewport.height,
        imageWidth,
        imageHeight,
      ),
    [imageHeight, imageWidth, viewport.height, viewport.width],
  );

  const defaultLayerId = layers[0]?.id ?? activeLayerId;

  const activeLayerIsVisible = useMemo(() => {
    const found = layers.find((l) => l.id === activeLayerId);
    return found ? found.visible : true;
  }, [activeLayerId, layers]);

  const cancelDraftStroke = useCallback(() => {
    if (rafFrameRef.current !== null) {
      cancelAnimationFrame(rafFrameRef.current);
      rafFrameRef.current = null;
    }
    isDrawingActiveRef.current = false;
    workingPathBuilderRef.current = null;
    draftPointsRef.current = [];
    tapPlacementCandidateRef.current = null;
    setLiveStroke(null);
  }, []);

  const flushLiveStrokeToScreen = useCallback(() => {
    rafFrameRef.current = null;
    if (!isDrawingActiveRef.current || !workingPathBuilderRef.current) {
      return;
    }
    const isEraser = activeTool === 'eraser';
    const snapshotPath = workingPathBuilderRef.current.build();
    setLiveStroke({
      layerId: activeLayerId,
      path: snapshotPath,
      color: isEraser ? '#000000' : brushSettings.color,
      width: brushSettings.width,
      opacity: brushSettings.opacity,
      blurSigma: computeBlurSigmaForHardness(
        brushSettings.width,
        brushSettings.hardness,
      ),
      isEraser,
    });
  }, [
    activeLayerId,
    activeTool,
    brushSettings.color,
    brushSettings.hardness,
    brushSettings.opacity,
    brushSettings.width,
  ]);

  const scheduleLiveStrokeFlush = useCallback(() => {
    if (rafFrameRef.current !== null) {
      return;
    }
    rafFrameRef.current = requestAnimationFrame(flushLiveStrokeToScreen);
  }, [flushLiveStrokeToScreen]);

  // ---------------------------------------------------------------------------
  // Gesto 1: 1 dedo / stylus / mouse -> Desenho em TEMPO REAL ou clique no fundo
  // ---------------------------------------------------------------------------
  const singlePointerGesture = usePanGesture({
    disableReanimated: true,
    runOnJS: true,
    minPointers: 1,
    maxPointers: 1,
    minDistance: 0,
    onBegin: (event) => {
      if (event.numberOfPointers > 1 || isMultiTouchActiveRef.current) {
        cancelDraftStroke();
        return;
      }

      const pt = screenToImagePoint({
        screenX: event.x,
        screenY: event.y,
        camera: cameraRef.current,
        contain,
        imageWidth,
        imageHeight,
      });

      // Se houver um Texto/Post-it selecionado e o usuário clicar fora no fundo:
      // se a ferramenta não for pincel, prepara candidato de toque para desselecionar ou criar novo item
      if (!isStrokeDrawingTool(activeTool)) {
        tapPlacementCandidateRef.current = {
          imageX: pt.x,
          imageY: pt.y,
          isInsideImage: pt.isInsideImage,
          startScreenX: event.x,
          startScreenY: event.y,
          movedTooFar: false,
        };
        return;
      }

      if (selectedOverlay) {
        onSelectOverlay(null);
        onSetInlineEditingId(null);
      }

      if (!pt.isInsideImage || !activeLayerIsVisible) {
        cancelDraftStroke();
        return;
      }

      const pressure = normalizeStylusPressure(event.stylusData?.pressure);
      const firstTuple: StrokePointTuple = [pt.x, pt.y, pressure];

      const builder = Skia.PathBuilder.Make();
      builder.setIsVolatile(true);
      builder.moveTo(pt.x, pt.y);
      builder.lineTo(pt.x + 0.1, pt.y);

      workingPathBuilderRef.current = builder;
      draftPointsRef.current = [firstTuple];
      isDrawingActiveRef.current = true;

      flushLiveStrokeToScreen();
    },
    onUpdate: (event) => {
      if (event.numberOfPointers > 1 || isMultiTouchActiveRef.current) {
        cancelDraftStroke();
        return;
      }

      if (!isStrokeDrawingTool(activeTool)) {
        const candidate = tapPlacementCandidateRef.current;
        if (candidate) {
          const dx = event.x - candidate.startScreenX;
          const dy = event.y - candidate.startScreenY;
          if (dx * dx + dy * dy > 144) {
            candidate.movedTooFar = true;
          }
        }
        return;
      }

      if (!isDrawingActiveRef.current || !workingPathBuilderRef.current) {
        return;
      }

      const pt = screenToImagePoint({
        screenX: event.x,
        screenY: event.y,
        camera: cameraRef.current,
        contain,
        imageWidth,
        imageHeight,
        clampToBounds: true,
      });

      const prevPoints = draftPointsRef.current;
      const last = prevPoints[prevPoints.length - 1];
      if (last) {
        const dx = pt.x - last[0];
        const dy = pt.y - last[1];
        if (dx * dx + dy * dy < 0.12) {
          return;
        }

        const midX = (last[0] + pt.x) / 2;
        const midY = (last[1] + pt.y) / 2;
        workingPathBuilderRef.current.quadTo(last[0], last[1], midX, midY);
      }

      const pressure = normalizeStylusPressure(event.stylusData?.pressure);
      draftPointsRef.current.push([pt.x, pt.y, pressure]);

      scheduleLiveStrokeFlush();
    },
    onFinalize: (event) => {
      if (!isStrokeDrawingTool(activeTool)) {
        const candidate = tapPlacementCandidateRef.current;
        tapPlacementCandidateRef.current = null;
        if (
          candidate &&
          !candidate.movedTooFar &&
          !event.canceled &&
          !isMultiTouchActiveRef.current
        ) {
          // Se já havia uma caixa selecionada, o primeiro toque fora apenas fecha a seleção (como no Canva/PowerPoint!)
          if (selectedOverlay || inlineEditingId) {
            onSelectOverlay(null);
            onSetInlineEditingId(null);
            return;
          }
          if (candidate.isInsideImage) {
            if (activeTool === 'text') {
              onCreateTextAt(candidate.imageX, candidate.imageY);
            } else {
              onCreatePostItAt(candidate.imageX, candidate.imageY);
            }
          }
        }
        return;
      }

      if (!isDrawingActiveRef.current) {
        cancelDraftStroke();
        return;
      }

      const points = [...draftPointsRef.current];
      const abortedByPinch =
        (event.canceled || isMultiTouchActiveRef.current) && points.length <= 4;

      cancelDraftStroke();

      if (abortedByPinch || points.length === 0) {
        return;
      }

      onCommitStroke({
        id: generateUuid(),
        layerId: activeLayerId,
        tool: activeTool,
        color: activeTool === 'eraser' ? '#000000' : brushSettings.color,
        width: brushSettings.width,
        opacity: brushSettings.opacity,
        hardness: brushSettings.hardness,
        points,
      });
    },
  });

  // ---------------------------------------------------------------------------
  // Gesto 2: Pinça com 2 dedos (Zoom)
  // ---------------------------------------------------------------------------
  const pinchGesture = usePinchGesture({
    disableReanimated: true,
    runOnJS: true,
    onBegin: () => {
      isMultiTouchActiveRef.current = true;
      cancelDraftStroke();
    },
    onActivate: (event) => {
      isMultiTouchActiveRef.current = true;
      cancelDraftStroke();
      pinchBaseRef.current = {
        camera: cameraRef.current,
        focalX: event.focalX,
        focalY: event.focalY,
      };
    },
    onUpdate: (event) => {
      const base = pinchBaseRef.current;
      if (!base) {
        return;
      }

      const nextCamera = zoomCameraAroundPoint({
        startCamera: base.camera,
        nextScale: base.camera.scale * event.scale,
        startFocalX: base.focalX,
        startFocalY: base.focalY,
        currentFocalX: event.focalX,
        currentFocalY: event.focalY,
        viewportWidth: viewport.width,
        viewportHeight: viewport.height,
      });

      updateCamera(nextCamera);
    },
    onFinalize: () => {
      pinchBaseRef.current = null;
      isMultiTouchActiveRef.current = false;
    },
  });

  // ---------------------------------------------------------------------------
  // Gesto 3: Arraste com 2 dedos (Pan)
  // ---------------------------------------------------------------------------
  const twoFingerPanGesture = usePanGesture({
    disableReanimated: true,
    runOnJS: true,
    minPointers: 2,
    averageTouches: true,
    enableTrackpadTwoFingerGesture: true,
    onBegin: () => {
      isMultiTouchActiveRef.current = true;
      cancelDraftStroke();
    },
    onActivate: () => {
      isMultiTouchActiveRef.current = true;
      cancelDraftStroke();
      twoFingerPanBaseRef.current = {
        translateX: cameraRef.current.translateX,
        translateY: cameraRef.current.translateY,
      };
    },
    onUpdate: (event) => {
      if (pinchBaseRef.current) {
        return;
      }
      const base = twoFingerPanBaseRef.current;
      if (!base) {
        return;
      }

      const next = clampCameraViewport(
        {
          scale: cameraRef.current.scale,
          translateX: base.translateX + event.translationX,
          translateY: base.translateY + event.translationY,
        },
        viewport.width,
        viewport.height,
      );
      updateCamera(next);
    },
    onFinalize: () => {
      twoFingerPanBaseRef.current = null;
      isMultiTouchActiveRef.current = false;
    },
  });

  const composedGesture = useSimultaneousGestures(
    singlePointerGesture,
    pinchGesture,
    twoFingerPanGesture,
  );

  const descriptorsByLayerId = useMemo(() => {
    const map = new Map<string, RenderableStrokeDescriptor[]>();
    for (const stroke of strokes) {
      const desc = buildRenderableStroke(
        stroke,
        smoothStrokeEnabled,
        defaultLayerId,
      );
      const bucket = map.get(desc.layerId);
      if (bucket) {
        bucket.push(desc);
      } else {
        map.set(desc.layerId, [desc]);
      }
    }
    return map;
  }, [defaultLayerId, smoothStrokeEnabled, strokes]);

  const visibleLayerMap = useMemo(() => {
    const m = new Map<string, AnnotationLayer>();
    for (const l of layers) {
      if (l.visible) {
        m.set(l.id, l);
      }
    }
    return m;
  }, [layers]);

  // Ordenação visual unificada (Textos + Post-its) por zIndex crescente
  const orderedOverlays = useMemo<UnifiedOverlayEntry[]>(() => {
    const entries: UnifiedOverlayEntry[] = [];
    textItems.forEach((item, idx) => {
      entries.push({
        kind: 'text',
        zIndex: item.zIndex ?? idx + 1,
        item,
      });
    });
    const offset = textItems.length;
    postItItems.forEach((item, idx) => {
      entries.push({
        kind: 'postit',
        zIndex: item.zIndex ?? offset + idx + 1,
        item,
      });
    });
    return entries.sort((a, b) => a.zIndex - b.zIndex);
  }, [postItItems, textItems]);

  const handleLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setViewport({ width, height });
    }
  };

  const handleStepZoom = (factor: number) => {
    const centerX = viewport.width / 2;
    const centerY = viewport.height / 2;
    const next = zoomCameraAroundPoint({
      startCamera: cameraRef.current,
      nextScale: cameraRef.current.scale * factor,
      startFocalX: centerX,
      startFocalY: centerY,
      currentFocalX: centerX,
      currentFocalY: centerY,
      viewportWidth: viewport.width,
      viewportHeight: viewport.height,
    });
    updateCamera(next);
  };

  const webWheelProps =
    Platform.OS === 'web'
      ? ({
          onWheel: (e: {
            deltaY: number;
            nativeEvent?: { offsetX?: number; offsetY?: number };
            preventDefault?: () => void;
          }) => {
            e.preventDefault?.();
            const factor = e.deltaY < 0 ? 1.14 : 0.88;
            const focalX = e.nativeEvent?.offsetX ?? viewport.width / 2;
            const focalY = e.nativeEvent?.offsetY ?? viewport.height / 2;
            const next = zoomCameraAroundPoint({
              startCamera: cameraRef.current,
              nextScale: cameraRef.current.scale * factor,
              startFocalX: focalX,
              startFocalY: focalY,
              currentFocalX: focalX,
              currentFocalY: focalY,
              viewportWidth: viewport.width,
              viewportHeight: viewport.height,
            });
            updateCamera(next);
          },
        } as Record<string, unknown>)
      : {};

  const zoomPercent = Math.round(camera.scale * 100);

  // Posiciona a pílula de zoom dinamicamente sem colidir com a extremidade escolhida da barra!
  const zoomPositionStyle =
    toolbarDockEdge === 'bottom'
      ? styles.zoomTopRight
      : toolbarDockEdge === 'right'
        ? styles.zoomBottomLeft
        : styles.zoomBottomRight;

  return (
    <View
      onLayout={handleLayout}
      style={[styles.stageContainer, { backgroundColor: colors.bgStudio }]}
      {...webWheelProps}
    >
      {!skImage ? (
        <View style={styles.loadingOverlay}>
          <ActivityIndicator size="large" color={colors.accent} />
          <Text style={[styles.loadingText, { color: colors.textMuted }]}>
            Carregando página...
          </Text>
        </View>
      ) : null}

      {viewport.width > 0 && viewport.height > 0 ? (
        <>
          <GestureDetector gesture={composedGesture}>
            <View style={styles.flex}>
              <Canvas style={styles.flex}>
                <Group
                  transform={[
                    { translateX: camera.translateX },
                    { translateY: camera.translateY },
                    { scale: camera.scale },
                    { translateX: contain.offsetX },
                    { translateY: contain.offsetY },
                    { scale: contain.fitScale },
                  ]}
                  clip={{
                    x: 0,
                    y: 0,
                    width: imageWidth,
                    height: imageHeight,
                  }}
                >
                  <Rect
                    x={0}
                    y={0}
                    width={imageWidth}
                    height={imageHeight}
                    color="#FFFFFF"
                  />
                  {skImage ? (
                    <SkiaImage
                      image={skImage}
                      x={0}
                      y={0}
                      width={imageWidth}
                      height={imageHeight}
                      fit="fill"
                    />
                  ) : null}

                  {layers.map((layer) => {
                    if (!layer.visible || layer.opacity <= 0) {
                      return null;
                    }
                    const layerDescriptors =
                      descriptorsByLayerId.get(layer.id) ?? [];
                    const hasLiveHere =
                      liveStroke !== null && liveStroke.layerId === layer.id;

                    if (layerDescriptors.length === 0 && !hasLiveHere) {
                      return null;
                    }

                    return (
                      <Group
                        key={layer.id}
                        layer={<Paint opacity={layer.opacity} />}
                      >
                        <MemoizedFinishedStrokes
                          descriptors={layerDescriptors}
                        />

                        {hasLiveHere && liveStroke ? (
                          <Path
                            path={liveStroke.path}
                            color={liveStroke.color}
                            opacity={liveStroke.opacity}
                            blendMode={
                              liveStroke.isEraser ? 'dstOut' : 'srcOver'
                            }
                            style="stroke"
                            strokeWidth={liveStroke.width}
                            strokeCap="round"
                            strokeJoin="round"
                          >
                            {liveStroke.blurSigma > 0 ? (
                              <BlurMask
                                blur={liveStroke.blurSigma}
                                style="normal"
                                respectCTM
                              />
                            ) : null}
                          </Path>
                        ) : null}
                      </Group>
                    );
                  })}
                </Group>
              </Canvas>
            </View>
          </GestureDetector>

          {/* Camada interativa de Textos e Post-its redimensionáveis pelas bordas (PowerPoint / Canva) */}
          <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
            {orderedOverlays.map((entry) => {
              if (entry.kind === 'text') {
                const item = entry.item;
                const parentLayer = visibleLayerMap.get(item.layerId);
                if (!parentLayer || parentLayer.opacity <= 0) {
                  return null;
                }
                const pos = imageToScreenPoint({
                  imageX: item.x,
                  imageY: item.y,
                  camera,
                  contain,
                });
                const fontPlatform = FONT_FAMILY_OPTIONS.find(
                  (f) => f.id === item.fontFamily,
                )?.platformFont;
                const isSelected =
                  selectedOverlay?.kind === 'text' &&
                  selectedOverlay.id === item.id;
                const isEditing = isSelected && inlineEditingId === item.id;
                const ref: SelectedOverlayRef = { kind: 'text', id: item.id };

                return (
                  <ResizableOverlayBox
                    key={`text-${item.id}`}
                    imageX={item.x}
                    imageY={item.y}
                    imageWidthPx={item.width ?? 340}
                    imageHeightPx={item.height}
                    baseFontSize={item.fontSize}
                    minWidthPx={70}
                    minHeightPx={32}
                    scaleFontOnCorners
                    totalScale={pos.totalScale}
                    screenX={pos.screenX}
                    screenY={pos.screenY}
                    opacity={parentLayer.opacity}
                    zIndex={entry.zIndex}
                    isSelected={isSelected}
                    isEditingInline={isEditing}
                    onSelect={() => {
                      onSelectOverlay(ref);
                      onSetInlineEditingId(null);
                    }}
                    onStartInlineEdit={() => {
                      onSelectOverlay(ref);
                      onSetInlineEditingId(isEditing ? null : item.id);
                    }}
                    onBringForward={() => onReorderOverlayZ(ref, 'forward')}
                    onSendBackward={() => onReorderOverlayZ(ref, 'backward')}
                    onDuplicate={() => onDuplicateOverlay(ref)}
                    onDelete={() => onDeleteOverlay(ref)}
                    onCommitGeometry={(patch: OverlayBoxGeometryPatch) => {
                      onUpdateTextItem(item.id, {
                        x: patch.x,
                        y: patch.y,
                        width: patch.width,
                        height: patch.height,
                        ...(patch.fontSize !== undefined
                          ? { fontSize: patch.fontSize }
                          : {}),
                      });
                    }}
                  >
                    {({ scaledWidth, scaledMinHeight, scaledFontSize }) => {
                      const effectiveFont =
                        scaledFontSize ??
                        Math.max(9, item.fontSize * pos.totalScale);

                      return (
                        <View
                          style={[
                            styles.textBoxSurface,
                            {
                              width: scaledWidth,
                              minHeight: scaledMinHeight,
                              backgroundColor:
                                item.backgroundColor === 'transparent'
                                  ? 'transparent'
                                  : item.backgroundColor,
                              paddingHorizontal: Math.max(
                                6,
                                10 * pos.totalScale,
                              ),
                              paddingVertical: Math.max(4, 6 * pos.totalScale),
                              borderRadius: Math.max(4, 8 * pos.totalScale),
                            },
                          ]}
                        >
                          {isEditing ? (
                            <TextInput
                              value={item.content}
                              onChangeText={(nextText) =>
                                onUpdateTextItem(item.id, { content: nextText })
                              }
                              multiline
                              autoFocus
                              placeholder="Digite seu texto..."
                              placeholderTextColor="rgba(100, 116, 139, 0.7)"
                              style={[
                                styles.inlineTextInput,
                                {
                                  color: item.textColor,
                                  fontSize: effectiveFont,
                                  fontFamily: fontPlatform,
                                  fontWeight:
                                    TEXT_PRESET_CONFIG[item.preset].fontWeight,
                                },
                              ]}
                            />
                          ) : (
                            <Text
                              style={{
                                color: item.textColor,
                                fontSize: effectiveFont,
                                fontFamily: fontPlatform,
                                fontWeight:
                                  TEXT_PRESET_CONFIG[item.preset].fontWeight,
                              }}
                            >
                              {item.content.length > 0
                                ? item.content
                                : 'Toque para digitar...'}
                            </Text>
                          )}
                        </View>
                      );
                    }}
                  </ResizableOverlayBox>
                );
              }

              // Renderização de Post-it / Sticker redimensionável + opacidade própria
              const note = entry.item;
              const parentLayer = visibleLayerMap.get(note.layerId);
              if (!parentLayer || parentLayer.opacity <= 0) {
                return null;
              }
              const pos = imageToScreenPoint({
                imageX: note.x,
                imageY: note.y,
                camera,
                contain,
              });
              const noteOpacity =
                parentLayer.opacity *
                Math.min(1, Math.max(0.1, note.opacity ?? 0.96));
              const isSelected =
                selectedOverlay?.kind === 'postit' &&
                selectedOverlay.id === note.id;
              const isEditing = isSelected && inlineEditingId === note.id;
              const ref: SelectedOverlayRef = { kind: 'postit', id: note.id };

              return (
                <ResizableOverlayBox
                  key={`postit-${note.id}`}
                  imageX={note.x}
                  imageY={note.y}
                  imageWidthPx={note.collapsed ? 190 : note.width}
                  imageHeightPx={note.collapsed ? undefined : note.height}
                  baseFontSize={note.fontSize}
                  minWidthPx={120}
                  minHeightPx={80}
                  disableVerticalResize={Boolean(note.collapsed)}
                  totalScale={pos.totalScale}
                  screenX={pos.screenX}
                  screenY={pos.screenY}
                  opacity={noteOpacity}
                  zIndex={entry.zIndex}
                  isSelected={isSelected}
                  isEditingInline={isEditing}
                  onSelect={() => {
                    onSelectOverlay(ref);
                    onSetInlineEditingId(null);
                  }}
                  onStartInlineEdit={() => {
                    if (note.collapsed) {
                      onUpdatePostItItem(note.id, { collapsed: false });
                    }
                    onSelectOverlay(ref);
                    onSetInlineEditingId(isEditing ? null : note.id);
                  }}
                  onBringForward={() => onReorderOverlayZ(ref, 'forward')}
                  onSendBackward={() => onReorderOverlayZ(ref, 'backward')}
                  onDuplicate={() => onDuplicateOverlay(ref)}
                  onDelete={() => onDeleteOverlay(ref)}
                  onCommitGeometry={(patch: OverlayBoxGeometryPatch) => {
                    onUpdatePostItItem(note.id, {
                      x: patch.x,
                      y: patch.y,
                      ...(note.collapsed ? {} : { width: patch.width }),
                      ...(note.collapsed ? {} : { height: patch.height }),
                    });
                  }}
                >
                  {({ scaledWidth, scaledMinHeight }) => {
                    const scaledFont = Math.max(
                      10,
                      note.fontSize * pos.totalScale,
                    );
                    return (
                      <View
                        style={[
                          styles.postItSticker,
                          {
                            width: scaledWidth,
                            minHeight: note.collapsed
                              ? undefined
                              : scaledMinHeight,
                            backgroundColor: note.paperColor,
                          },
                        ]}
                      >
                        <View style={styles.postItHeaderRow}>
                          {isEditing ? (
                            <TextInput
                              value={note.title}
                              onChangeText={(nextTitle) =>
                                onUpdatePostItItem(note.id, {
                                  title: nextTitle,
                                })
                              }
                              placeholder="Título do Post-it..."
                              placeholderTextColor="rgba(15, 23, 42, 0.45)"
                              style={[
                                styles.postItTitleInput,
                                {
                                  color: note.textColor,
                                  fontSize: Math.max(11, scaledFont * 0.94),
                                },
                              ]}
                            />
                          ) : (
                            <Text
                              numberOfLines={1}
                              style={[
                                styles.postItTitleText,
                                {
                                  color: note.textColor,
                                  fontSize: Math.max(11, scaledFont * 0.94),
                                },
                              ]}
                            >
                              {note.title || 'Post-it'}
                            </Text>
                          )}

                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={
                              note.collapsed
                                ? 'Expandir Post-it'
                                : 'Recolher Post-it'
                            }
                            hitSlop={8}
                            onPress={() =>
                              onUpdatePostItItem(note.id, {
                                collapsed: !note.collapsed,
                              })
                            }
                            style={styles.collapsePostItBtn}
                          >
                            <Ionicons
                              name={
                                note.collapsed
                                  ? 'chevron-down-outline'
                                  : 'remove-outline'
                              }
                              size={15}
                              color={note.textColor}
                            />
                          </Pressable>
                        </View>

                        {!note.collapsed ? (
                          isEditing ? (
                            <TextInput
                              value={note.content}
                              onChangeText={(nextBody) =>
                                onUpdatePostItItem(note.id, {
                                  content: nextBody,
                                })
                              }
                              multiline
                              autoFocus
                              placeholder="Escreva o lembrete..."
                              placeholderTextColor="rgba(15, 23, 42, 0.42)"
                              style={[
                                styles.postItBodyInput,
                                {
                                  color: note.textColor,
                                  fontSize: scaledFont,
                                  lineHeight: scaledFont * 1.3,
                                },
                              ]}
                            />
                          ) : (
                            <Text
                              style={{
                                color: note.textColor,
                                fontSize: scaledFont,
                                lineHeight: scaledFont * 1.3,
                              }}
                            >
                              {note.content.trim().length > 0
                                ? note.content
                                : 'Toque para escrever...'}
                            </Text>
                          )
                        ) : null}
                      </View>
                    );
                  }}
                </ResizableOverlayBox>
              );
            })}
          </View>
        </>
      ) : null}

      {/* Pílula flutuante viva de Zoom (reposiciona automaticamente conforme a aba de ferramentas) */}
      <View
        style={[
          styles.zoomControlsPill,
          {
            backgroundColor: colors.bgFloating,
            borderColor: colors.border,
          },
          zoomPositionStyle,
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Reduzir zoom"
          disabled={camera.scale <= MIN_CAMERA_SCALE + 0.01}
          onPress={() => handleStepZoom(0.8)}
          style={styles.zoomIconBtn}
        >
          <Ionicons
            name="remove"
            size={17}
            color={
              camera.scale <= MIN_CAMERA_SCALE + 0.01
                ? colors.border
                : colors.textSecondary
            }
          />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Restaurar zoom para 100%"
          onPress={() => updateCamera(INITIAL_CAMERA)}
          style={styles.zoomLabelBtn}
        >
          <Text
            style={[styles.zoomLabelText, { color: colors.textSecondary }]}
          >
            {zoomPercent}%
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Aumentar zoom"
          disabled={camera.scale >= MAX_CAMERA_SCALE - 0.01}
          onPress={() => handleStepZoom(1.25)}
          style={styles.zoomIconBtn}
        >
          <Ionicons
            name="add"
            size={17}
            color={
              camera.scale >= MAX_CAMERA_SCALE - 0.01
                ? colors.border
                : colors.textSecondary
            }
          />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stageContainer: {
    flex: 1,
    backgroundColor: '#EEF2F7',
    position: 'relative',
    overflow: 'hidden',
  },
  flex: {
    flex: 1,
  },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    zIndex: 2,
  },
  loadingText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#64748B',
  },
  textBoxSurface: {
    justifyContent: 'flex-start',
  },
  inlineTextInput: {
    padding: 0,
    margin: 0,
    minHeight: 24,
  },
  postItSticker: {
    borderRadius: 12,
    padding: 11,
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.12)',
    shadowColor: '#0F172A',
    shadowOpacity: 0.14,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5,
    gap: 6,
  },
  postItHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(15, 23, 42, 0.08)',
    paddingBottom: 4,
  },
  postItTitleText: {
    flex: 1,
    fontWeight: '800',
  },
  postItTitleInput: {
    flex: 1,
    fontWeight: '800',
    padding: 0,
    margin: 0,
  },
  postItBodyInput: {
    padding: 0,
    margin: 0,
    minHeight: 44,
    textAlignVertical: 'top',
  },
  collapsePostItBtn: {
    width: 24,
    height: 24,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.07)',
  },
  zoomControlsPill: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
    paddingHorizontal: 2,
  },
  zoomBottomRight: {
    right: 14,
    bottom: 14,
  },
  zoomTopRight: {
    right: 14,
    top: 14,
  },
  zoomBottomLeft: {
    left: 14,
    bottom: 14,
  },
  zoomIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomLabelBtn: {
    minHeight: 34,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomLabelText: {
    color: '#334155',
    fontSize: 12,
    fontWeight: '800',
  },
});
