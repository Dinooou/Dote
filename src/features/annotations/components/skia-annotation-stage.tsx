import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  Platform,
  Pressable,
  StyleSheet,
  Text,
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
} from '@/core/supabase/database.types';
import { isBrushOrEraserTool } from '@/features/annotations/components/drawing-toolbar';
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
  TEXT_PRESET_CONFIG,
} from '@/features/annotations/types';
import { generateUuid } from '@/shared/utils/uuid';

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
  onCommitStroke: (stroke: AnnotationStroke) => void;
  onRequestAddTextAt: (imageX: number, imageY: number) => void;
  onRequestEditText: (item: AnnotationTextItem) => void;
  onMoveTextItem: (id: string, nextX: number, nextY: number) => void;
  onRequestAddPostItAt: (imageX: number, imageY: number) => void;
  onRequestEditPostIt: (item: AnnotationPostItItem) => void;
  onMovePostItItem: (id: string, nextX: number, nextY: number) => void;
  onTogglePostItCollapsed: (id: string) => void;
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

interface DraggableOverlayBoxProps {
  imageX: number;
  imageY: number;
  totalScale: number;
  screenX: number;
  screenY: number;
  opacity: number;
  onTap: () => void;
  onCommitMove: (nextImageX: number, nextImageY: number) => void;
  children: React.ReactNode;
}

/**
 * Container flutuante sincronizado com o zoom/pan da página que permite:
 * - Toque simples -> abrir modal de edição do Texto ou Post-it;
 * - Arrastar com 1 dedo/mouse -> reposicionar suavemente em tempo real.
 */
function DraggableOverlayBox({
  imageX,
  imageY,
  totalScale,
  screenX,
  screenY,
  opacity,
  onTap,
  onCommitMove,
  children,
}: DraggableOverlayBoxProps) {
  const dragStartRef = useRef<{
    pageX: number;
    pageY: number;
    moved: boolean;
  } | null>(null);
  const [dragOffset, setDragOffset] = useState<{ dx: number; dy: number }>({
    dx: 0,
    dy: 0,
  });

  const handleGrant = (e: GestureResponderEvent) => {
    dragStartRef.current = {
      pageX: e.nativeEvent.pageX,
      pageY: e.nativeEvent.pageY,
      moved: false,
    };
    setDragOffset({ dx: 0, dy: 0 });
  };

  const handleMove = (e: GestureResponderEvent) => {
    const start = dragStartRef.current;
    if (!start) {
      return;
    }
    const dx = e.nativeEvent.pageX - start.pageX;
    const dy = e.nativeEvent.pageY - start.pageY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      start.moved = true;
    }
    setDragOffset({ dx, dy });
  };

  const handleRelease = (e: GestureResponderEvent) => {
    const start = dragStartRef.current;
    dragStartRef.current = null;

    if (!start) {
      setDragOffset({ dx: 0, dy: 0 });
      return;
    }

    const dx = e.nativeEvent.pageX - start.pageX;
    const dy = e.nativeEvent.pageY - start.pageY;
    setDragOffset({ dx: 0, dy: 0 });

    if (!start.moved) {
      onTap();
      return;
    }

    const safeScale = Math.max(0.05, totalScale);
    const nextX = Math.max(0, Math.round((imageX + dx / safeScale) * 100) / 100);
    const nextY = Math.max(0, Math.round((imageY + dy / safeScale) * 100) / 100);
    onCommitMove(nextX, nextY);
  };

  return (
    <View
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={handleGrant}
      onResponderMove={handleMove}
      onResponderRelease={handleRelease}
      onResponderTerminate={() => {
        dragStartRef.current = null;
        setDragOffset({ dx: 0, dy: 0 });
      }}
      style={{
        position: 'absolute',
        left: screenX + dragOffset.dx,
        top: screenY + dragOffset.dy,
        opacity,
      }}
    >
      {children}
    </View>
  );
}

interface LiveStrokeState {
  layerId: string;
  path: SkPath;
  color: string;
  width: number;
  opacity: number;
  blurSigma: number;
  isEraser: boolean;
}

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
  onCommitStroke,
  onRequestAddTextAt,
  onRequestEditText,
  onMoveTextItem,
  onRequestAddPostItAt,
  onRequestEditPostIt,
  onMovePostItItem,
  onTogglePostItCollapsed,
}: SkiaAnnotationStageProps) {
  const skImage = useImage(imageUri);

  const [viewport, setViewport] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [camera, setCamera] = useState<CameraViewportState>(INITIAL_CAMERA);
  const cameraRef = useRef<CameraViewportState>(INITIAL_CAMERA);

  // Estado incremental leve do traço em andamento (atualizado via requestAnimationFrame a 60fps!)
  const [liveStroke, setLiveStroke] = useState<LiveStrokeState | null>(null);
  const workingPathBuilderRef = useRef<SkPathBuilder | null>(null);
  const draftPointsRef = useRef<StrokePointTuple[]>([]);
  const isDrawingActiveRef = useRef<boolean>(false);
  const isMultiTouchActiveRef = useRef<boolean>(false);
  const rafFrameRef = useRef<number | null>(null);

  const tapPlacementCandidateRef = useRef<{
    imageX: number;
    imageY: number;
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
  // Gesto 1: 1 dedo / caneta stylus / mouse -> Desenho em TEMPO REAL (disableReanimated: true!)
  // Nota: disableReanimated: true garante no RNGH v3 que onUpdate dispare continuamente na JS thread!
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

      if (!pt.isInsideImage || !activeLayerIsVisible) {
        cancelDraftStroke();
        return;
      }

      if (!isBrushOrEraserTool(activeTool)) {
        tapPlacementCandidateRef.current = {
          imageX: pt.x,
          imageY: pt.y,
          startScreenX: event.x,
          startScreenY: event.y,
          movedTooFar: false,
        };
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

      if (!isBrushOrEraserTool(activeTool)) {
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

        // Incrementa a curva quadrática incrementalmente em O(1) sem reprocessar o início!
        const midX = (last[0] + pt.x) / 2;
        const midY = (last[1] + pt.y) / 2;
        workingPathBuilderRef.current.quadTo(last[0], last[1], midX, midY);
      }

      const pressure = normalizeStylusPressure(event.stylusData?.pressure);
      draftPointsRef.current.push([pt.x, pt.y, pressure]);

      scheduleLiveStrokeFlush();
    },
    onFinalize: (event) => {
      if (!isBrushOrEraserTool(activeTool)) {
        const candidate = tapPlacementCandidateRef.current;
        tapPlacementCandidateRef.current = null;
        if (
          candidate &&
          !candidate.movedTooFar &&
          !event.canceled &&
          !isMultiTouchActiveRef.current
        ) {
          if (activeTool === 'text') {
            onRequestAddTextAt(candidate.imageX, candidate.imageY);
          } else {
            onRequestAddPostItAt(candidate.imageX, candidate.imageY);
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

  // Agrupa descritores de traços finalizados por camada (memoizado)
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

  return (
    <View onLayout={handleLayout} style={styles.stageContainer} {...webWheelProps}>
      {!skImage ? (
        <View style={styles.loadingOverlay}>
          <ActivityIndicator size="large" color="#1D4ED8" />
          <Text style={styles.loadingText}>Carregando página...</Text>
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
                  {/* Folha branca base e foto original intacta ao fundo */}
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

                  {/* Cada Layer é isolada em um buffer offscreen (<Group layer>):
                      a borracha (blendMode="dstOut") recorta APENAS a tinta daquela camada! */}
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

          {/* Camada interativa de Textos Editáveis e Stickers Post-it sincronizada com o Zoom/Pan */}
          <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
            {textItems.map((item) => {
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
              const scaledFontSize = Math.max(8, item.fontSize * pos.totalScale);

              return (
                <DraggableOverlayBox
                  key={item.id}
                  imageX={item.x}
                  imageY={item.y}
                  totalScale={pos.totalScale}
                  screenX={pos.screenX}
                  screenY={pos.screenY}
                  opacity={parentLayer.opacity}
                  onTap={() => onRequestEditText(item)}
                  onCommitMove={(nx, ny) => onMoveTextItem(item.id, nx, ny)}
                >
                  <View
                    style={[
                      styles.textOverlayBadge,
                      {
                        backgroundColor:
                          item.backgroundColor === 'transparent'
                            ? 'transparent'
                            : item.backgroundColor,
                        paddingHorizontal: Math.max(4, 8 * pos.totalScale),
                        paddingVertical: Math.max(2, 4 * pos.totalScale),
                        borderRadius: Math.max(4, 8 * pos.totalScale),
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: item.textColor,
                        fontSize: scaledFontSize,
                        fontFamily: fontPlatform,
                        fontWeight: TEXT_PRESET_CONFIG[item.preset].fontWeight,
                      }}
                    >
                      {item.content}
                    </Text>
                  </View>
                </DraggableOverlayBox>
              );
            })}

            {postItItems.map((note) => {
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
              const scaledWidth = Math.max(
                110,
                (note.collapsed ? 180 : note.width) * pos.totalScale,
              );
              const scaledFont = Math.max(10, note.fontSize * pos.totalScale);

              return (
                <DraggableOverlayBox
                  key={note.id}
                  imageX={note.x}
                  imageY={note.y}
                  totalScale={pos.totalScale}
                  screenX={pos.screenX}
                  screenY={pos.screenY}
                  opacity={parentLayer.opacity}
                  onTap={() => onRequestEditPostIt(note)}
                  onCommitMove={(nx, ny) => onMovePostItItem(note.id, nx, ny)}
                >
                  <View
                    style={[
                      styles.postItSticker,
                      {
                        width: scaledWidth,
                        backgroundColor: note.paperColor,
                      },
                    ]}
                  >
                    <View style={styles.postItHeaderRow}>
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.postItTitleText,
                          {
                            color: note.textColor,
                            fontSize: Math.max(11, scaledFont * 0.92),
                          },
                        ]}
                      >
                        {note.title || 'Post-it'}
                      </Text>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={
                          note.collapsed
                            ? 'Expandir Post-it'
                            : 'Recolher Post-it'
                        }
                        hitSlop={8}
                        onPress={() => onTogglePostItCollapsed(note.id)}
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

                    {!note.collapsed && note.content.trim().length > 0 ? (
                      <Text
                        style={{
                          color: note.textColor,
                          fontSize: scaledFont,
                          lineHeight: scaledFont * 1.32,
                        }}
                      >
                        {note.content}
                      </Text>
                    ) : null}
                  </View>
                </DraggableOverlayBox>
              );
            })}
          </View>
        </>
      ) : null}

      {/* Pílula flutuante de Zoom em Tema Claro */}
      <View style={styles.zoomControlsPill}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Reduzir zoom"
          disabled={camera.scale <= MIN_CAMERA_SCALE + 0.01}
          onPress={() => handleStepZoom(0.8)}
          style={styles.zoomIconBtn}
        >
          <Ionicons
            name="remove"
            size={18}
            color={
              camera.scale <= MIN_CAMERA_SCALE + 0.01 ? '#CBD5E1' : '#0F172A'
            }
          />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Restaurar zoom para 100%"
          onPress={() => updateCamera(INITIAL_CAMERA)}
          style={styles.zoomLabelBtn}
        >
          <Text style={styles.zoomLabelText}>{zoomPercent}%</Text>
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
            size={18}
            color={
              camera.scale >= MAX_CAMERA_SCALE - 0.01 ? '#CBD5E1' : '#0F172A'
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
    backgroundColor: '#E2E8F0', // Mesa de estudo clara destacando a folha de caderno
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
    color: '#475569',
  },
  textOverlayBadge: {
    maxWidth: 520,
  },
  postItSticker: {
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.16)',
    shadowColor: '#0F172A',
    shadowOpacity: 0.15,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
    gap: 4,
  },
  postItHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  postItTitleText: {
    flex: 1,
    fontWeight: '800',
  },
  collapsePostItBtn: {
    width: 24,
    height: 24,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.07)',
  },
  zoomControlsPill: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    overflow: 'hidden',
  },
  zoomIconBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomLabelBtn: {
    minHeight: 40,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomLabelText: {
    color: '#0F172A',
    fontSize: 12,
    fontWeight: '800',
  },
});
