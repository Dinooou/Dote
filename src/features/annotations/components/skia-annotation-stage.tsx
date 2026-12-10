import React, { useCallback, useMemo, useRef, useState } from 'react';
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
import {
  Canvas,
  Group,
  Path,
  Image as SkiaImage,
  useImage,
} from '@shopify/react-native-skia';
import {
  GestureDetector,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
} from 'react-native-gesture-handler';
import type {
  AnnotationStroke,
  StrokePointTuple,
} from '@/core/supabase/database.types';
import {
  buildRenderableStroke,
  clampCameraViewport,
  computeContainRect,
  findTopmostHitStrokeId,
  normalizeStylusPressure,
  screenToImagePoint,
  zoomCameraAroundPoint,
} from '@/features/annotations/stroke-geometry';
import {
  type CameraViewportState,
  type EditorTool,
  MAX_CAMERA_SCALE,
  MIN_CAMERA_SCALE,
} from '@/features/annotations/types';
import { generateUuid } from '@/shared/utils/uuid';

export interface SkiaAnnotationStageProps {
  imageUri: string;
  imageWidth: number;
  imageHeight: number;
  strokes: readonly AnnotationStroke[];
  activeTool: EditorTool;
  activeColor: string;
  activeWidth: number;
  smoothStrokeEnabled: boolean;
  onCommitStroke: (stroke: AnnotationStroke) => void;
  onEraseStroke: (strokeId: string) => void;
}

const INITIAL_CAMERA: CameraViewportState = {
  scale: 1,
  translateX: 0,
  translateY: 0,
};

export default function SkiaAnnotationStage({
  imageUri,
  imageWidth,
  imageHeight,
  strokes,
  activeTool,
  activeColor,
  activeWidth,
  smoothStrokeEnabled,
  onCommitStroke,
  onEraseStroke,
}: SkiaAnnotationStageProps) {
  const skImage = useImage(imageUri);

  const [viewport, setViewport] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [camera, setCamera] = useState<CameraViewportState>(INITIAL_CAMERA);
  const cameraRef = useRef<CameraViewportState>(INITIAL_CAMERA);

  const [draftStroke, setDraftStroke] = useState<AnnotationStroke | null>(null);
  const draftPointsRef = useRef<StrokePointTuple[]>([]);
  const isDrawingActiveRef = useRef<boolean>(false);
  const isMultiTouchActiveRef = useRef<boolean>(false);

  // Estado inicial capturado no início de um gesto de 2 dedos (pinça / pan)
  const pinchBaseRef = useRef<{
    camera: CameraViewportState;
    focalX: number;
    focalY: number;
  } | null>(null);

  const twoFingerPanBaseRef = useRef<{
    translateX: number;
    translateY: number;
  } | null>(null);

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

  const cancelDraftStroke = useCallback(() => {
    isDrawingActiveRef.current = false;
    draftPointsRef.current = [];
    setDraftStroke(null);
  }, []);

  const eraseAtScreenCoords = useCallback(
    (screenX: number, screenY: number) => {
      if (contain.fitScale <= 0) {
        return;
      }

      const currentCamera = cameraRef.current;
      const pt = screenToImagePoint({
        screenX,
        screenY,
        camera: currentCamera,
        contain,
        imageWidth,
        imageHeight,
      });

      if (!pt.isInsideImage) {
        return;
      }

      // Mantém um raio confortável de ~18 dp na tela independentemente do zoom atual
      const eraserRadiusImagePx =
        18 / Math.max(0.05, contain.fitScale * currentCamera.scale);

      const hitId = findTopmostHitStrokeId({
        strokes,
        imageX: pt.x,
        imageY: pt.y,
        eraserRadiusImagePx,
      });

      if (hitId) {
        onEraseStroke(hitId);
      }
    },
    [contain, imageHeight, imageWidth, onEraseStroke, strokes],
  );

  // ---------------------------------------------------------------------------
  // Gesto 1: 1 dedo, caneta stylus (com pressão) ou mouse -> Desenhar / Apagar
  // ---------------------------------------------------------------------------
  const singlePointerGesture = usePanGesture({
    minPointers: 1,
    maxPointers: 1,
    minDistance: 0,
    runOnJS: true,
    onBegin: (event) => {
      if (event.numberOfPointers > 1 || isMultiTouchActiveRef.current) {
        cancelDraftStroke();
        return;
      }

      if (activeTool === 'eraser') {
        eraseAtScreenCoords(event.x, event.y);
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

      if (!pt.isInsideImage) {
        cancelDraftStroke();
        return;
      }

      const pressure = normalizeStylusPressure(event.stylusData?.pressure);
      const firstTuple: StrokePointTuple = [pt.x, pt.y, pressure];

      isDrawingActiveRef.current = true;
      draftPointsRef.current = [firstTuple];
      setDraftStroke({
        id: 'draft',
        tool: activeTool,
        color: activeColor,
        width: activeWidth,
        points: [firstTuple],
      });
    },
    onUpdate: (event) => {
      if (event.numberOfPointers > 1 || isMultiTouchActiveRef.current) {
        cancelDraftStroke();
        return;
      }

      if (activeTool === 'eraser') {
        eraseAtScreenCoords(event.x, event.y);
        return;
      }

      if (!isDrawingActiveRef.current) {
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
        // Ignora ruído subpixel muito próximo (< 0.35 px da imagem) para manter o JSONB enxuto
        if (dx * dx + dy * dy < 0.12) {
          return;
        }
      }

      const pressure = normalizeStylusPressure(event.stylusData?.pressure);
      const nextPoints: StrokePointTuple[] = [
        ...prevPoints,
        [pt.x, pt.y, pressure],
      ];
      draftPointsRef.current = nextPoints;

      setDraftStroke({
        id: 'draft',
        tool: activeTool,
        color: activeColor,
        width: activeWidth,
        points: nextPoints,
      });
    },
    onFinalize: (event) => {
      if (activeTool === 'eraser' || !isDrawingActiveRef.current) {
        cancelDraftStroke();
        return;
      }

      const points = draftPointsRef.current;
      const abortedByPinch =
        (event.canceled || isMultiTouchActiveRef.current) && points.length <= 4;

      cancelDraftStroke();

      if (abortedByPinch || points.length === 0) {
        return;
      }

      onCommitStroke({
        id: generateUuid(),
        tool: activeTool,
        color: activeColor,
        width: activeWidth,
        points,
      });
    },
  });

  // ---------------------------------------------------------------------------
  // Gesto 2: Pinça com 2 dedos (Zoom ao redor do centro focal)
  // ---------------------------------------------------------------------------
  const pinchGesture = usePinchGesture({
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
  // Gesto 3: Arraste com 2 dedos (Pan da câmera)
  // ---------------------------------------------------------------------------
  const twoFingerPanGesture = usePanGesture({
    minPointers: 2,
    averageTouches: true,
    enableTrackpadTwoFingerGesture: true,
    runOnJS: true,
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
      // Se a pinça já estiver atualizando translação via centro focal, evita somar duas vezes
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

  // Descritores vetoriais pré-calculados para os traços salvos e para o traço em andamento
  const renderedStrokes = useMemo(
    () =>
      strokes.map((stroke) =>
        buildRenderableStroke(stroke, smoothStrokeEnabled),
      ),
    [smoothStrokeEnabled, strokes],
  );

  const activeDraftDescriptor = useMemo(
    () =>
      draftStroke
        ? buildRenderableStroke(draftStroke, smoothStrokeEnabled)
        : null,
    [draftStroke, smoothStrokeEnabled],
  );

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

  const handleResetZoom = () => {
    updateCamera(INITIAL_CAMERA);
  };

  // Suporte complementar a roda do mouse / trackpad na versão Web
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
          <ActivityIndicator size="large" color="#60A5FA" />
          <Text style={styles.loadingText}>Decodificando imagem...</Text>
        </View>
      ) : null}

      {viewport.width > 0 && viewport.height > 0 ? (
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

                {renderedStrokes.map((desc) =>
                  desc.svgPath ? (
                    desc.mode === 'fill' ? (
                      <Path
                        key={desc.id}
                        path={desc.svgPath}
                        color={desc.color}
                        opacity={desc.opacity}
                        style="fill"
                      />
                    ) : (
                      <Path
                        key={desc.id}
                        path={desc.svgPath}
                        color={desc.color}
                        opacity={desc.opacity}
                        style="stroke"
                        strokeWidth={desc.strokeWidth}
                        strokeCap="round"
                        strokeJoin="round"
                      />
                    )
                  ) : null,
                )}

                {activeDraftDescriptor && activeDraftDescriptor.svgPath ? (
                  activeDraftDescriptor.mode === 'fill' ? (
                    <Path
                      path={activeDraftDescriptor.svgPath}
                      color={activeDraftDescriptor.color}
                      opacity={activeDraftDescriptor.opacity}
                      style="fill"
                    />
                  ) : (
                    <Path
                      path={activeDraftDescriptor.svgPath}
                      color={activeDraftDescriptor.color}
                      opacity={activeDraftDescriptor.opacity}
                      style="stroke"
                      strokeWidth={activeDraftDescriptor.strokeWidth}
                      strokeCap="round"
                      strokeJoin="round"
                    />
                  )
                ) : null}
              </Group>
            </Canvas>
          </View>
        </GestureDetector>
      ) : null}

      {/* Controles flutuantes discretos de zoom (úteis tanto para reset rápido no celular quanto para mouse na Web) */}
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
              camera.scale <= MIN_CAMERA_SCALE + 0.01 ? '#64748B' : '#F8FAFC'
            }
          />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Restaurar zoom para 100%"
          onPress={handleResetZoom}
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
              camera.scale >= MAX_CAMERA_SCALE - 0.01 ? '#64748B' : '#F8FAFC'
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
    backgroundColor: '#0B1120',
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
    color: '#CBD5E1',
  },
  zoomControlsPill: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.84)',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.28)',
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
    color: '#E2E8F0',
    fontSize: 12,
    fontWeight: '700',
  },
});
