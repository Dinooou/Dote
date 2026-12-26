import { getStroke } from 'perfect-freehand';
import type {
  AnnotationStroke,
  StrokePointTuple,
  StrokeTool,
} from '@/core/supabase/database.types';
import {
  type CameraViewportState,
  DEFAULT_BRUSH_SETTINGS,
  type ImageContainRect,
  MAX_CAMERA_SCALE,
  MIN_CAMERA_SCALE,
  type RenderableStrokeDescriptor,
} from '@/features/annotations/types';

export function roundCoordinate(value: number): number {
  return Math.round(value * 100) / 100;
}

export function normalizeStylusPressure(rawPressure?: number | null): number {
  if (
    typeof rawPressure !== 'number' ||
    !Number.isFinite(rawPressure) ||
    rawPressure <= 0
  ) {
    return 0.5;
  }
  const clamped = Math.min(1, Math.max(0.01, rawPressure));
  return Math.round(clamped * 1000) / 1000;
}

/**
 * Converte dureza [0..1] e espessura em sigma do filtro Gaussiano `<BlurMask>` do Skia.
 * - hardness = 1 (100% duro) -> blurSigma = 0 (borda 100% nítida)
 * - hardness = 0 (0% duro / aerógrafo) -> blurSigma proporcional ao raio do traço
 */
export function computeBlurSigmaForHardness(
  width: number,
  hardness: number,
): number {
  const clampedHardness = Math.min(1, Math.max(0, hardness));
  if (clampedHardness >= 0.98) {
    return 0;
  }
  const softness = 1 - clampedHardness;
  return roundCoordinate(Math.max(0.4, width * 0.38 * softness));
}

export function resolveStrokeOpacity(stroke: AnnotationStroke): number {
  if (typeof stroke.opacity === 'number' && Number.isFinite(stroke.opacity)) {
    return Math.min(1, Math.max(0.05, stroke.opacity));
  }
  return DEFAULT_BRUSH_SETTINGS[stroke.tool]?.opacity ?? 1;
}

export function resolveStrokeHardness(stroke: AnnotationStroke): number {
  if (typeof stroke.hardness === 'number' && Number.isFinite(stroke.hardness)) {
    return Math.min(1, Math.max(0, stroke.hardness));
  }
  return DEFAULT_BRUSH_SETTINGS[stroke.tool]?.hardness ?? 1;
}

/**
 * Calcula o retângulo centralizado ("contain") em que uma imagem `imageWidth x imageHeight`
 * cabe inteira dentro de um canvas de `viewportWidth x viewportHeight` sem distorção.
 */
export function computeContainRect(
  viewportWidth: number,
  viewportHeight: number,
  imageWidth: number,
  imageHeight: number,
): ImageContainRect {
  if (
    viewportWidth <= 0 ||
    viewportHeight <= 0 ||
    imageWidth <= 0 ||
    imageHeight <= 0
  ) {
    return {
      offsetX: 0,
      offsetY: 0,
      drawWidth: 0,
      drawHeight: 0,
      fitScale: 1,
    };
  }

  const fitScale = Math.min(
    viewportWidth / imageWidth,
    viewportHeight / imageHeight,
  );
  const drawWidth = imageWidth * fitScale;
  const drawHeight = imageHeight * fitScale;
  const offsetX = (viewportWidth - drawWidth) / 2;
  const offsetY = (viewportHeight - drawHeight) / 2;

  return {
    offsetX,
    offsetY,
    drawWidth,
    drawHeight,
    fitScale,
  };
}

/**
 * Converte um ponto do espaço da imagem `(imageX, imageY)` para coordenada de tela `(screenX, screenY)`.
 */
export function imageToScreenPoint(params: {
  imageX: number;
  imageY: number;
  camera: CameraViewportState;
  contain: ImageContainRect;
}): { screenX: number; screenY: number; totalScale: number } {
  const baseX = params.contain.offsetX + params.imageX * params.contain.fitScale;
  const baseY = params.contain.offsetY + params.imageY * params.contain.fitScale;
  return {
    screenX: baseX * params.camera.scale + params.camera.translateX,
    screenY: baseY * params.camera.scale + params.camera.translateY,
    totalScale: params.contain.fitScale * params.camera.scale,
  };
}

/**
 * Converte uma coordenada de toque na tela `(screenX, screenY)` para coordenadas em
 * pixels da imagem base `(0..imageWidth, 0..imageHeight)`.
 */
export function screenToImagePoint(params: {
  screenX: number;
  screenY: number;
  camera: CameraViewportState;
  contain: ImageContainRect;
  imageWidth: number;
  imageHeight: number;
  clampToBounds?: boolean;
}): { x: number; y: number; isInsideImage: boolean } {
  const { screenX, screenY, camera, contain, imageWidth, imageHeight } = params;

  if (contain.fitScale <= 0 || camera.scale <= 0) {
    return { x: 0, y: 0, isInsideImage: false };
  }

  const baseX = (screenX - camera.translateX) / camera.scale;
  const baseY = (screenY - camera.translateY) / camera.scale;

  const rawImageX = (baseX - contain.offsetX) / contain.fitScale;
  const rawImageY = (baseY - contain.offsetY) / contain.fitScale;

  const isInsideImage =
    rawImageX >= 0 &&
    rawImageX <= imageWidth &&
    rawImageY >= 0 &&
    rawImageY <= imageHeight;

  if (params.clampToBounds) {
    return {
      x: roundCoordinate(Math.min(imageWidth, Math.max(0, rawImageX))),
      y: roundCoordinate(Math.min(imageHeight, Math.max(0, rawImageY))),
      isInsideImage,
    };
  }

  return {
    x: roundCoordinate(rawImageX),
    y: roundCoordinate(rawImageY),
    isInsideImage,
  };
}

export function clampCameraViewport(
  camera: CameraViewportState,
  viewportWidth: number,
  viewportHeight: number,
): CameraViewportState {
  const scale = Math.min(
    MAX_CAMERA_SCALE,
    Math.max(MIN_CAMERA_SCALE, camera.scale),
  );

  if (scale <= 1.001 || viewportWidth <= 0 || viewportHeight <= 0) {
    return { scale: 1, translateX: 0, translateY: 0 };
  }

  const minTranslateX = viewportWidth - viewportWidth * scale;
  const minTranslateY = viewportHeight - viewportHeight * scale;

  const slackX = viewportWidth * 0.25;
  const slackY = viewportHeight * 0.25;

  const translateX = Math.min(
    slackX,
    Math.max(minTranslateX - slackX, camera.translateX),
  );
  const translateY = Math.min(
    slackY,
    Math.max(minTranslateY - slackY, camera.translateY),
  );

  return {
    scale,
    translateX,
    translateY,
  };
}

export function zoomCameraAroundPoint(params: {
  startCamera: CameraViewportState;
  nextScale: number;
  startFocalX: number;
  startFocalY: number;
  currentFocalX: number;
  currentFocalY: number;
  viewportWidth: number;
  viewportHeight: number;
}): CameraViewportState {
  const clampedScale = Math.min(
    MAX_CAMERA_SCALE,
    Math.max(MIN_CAMERA_SCALE, params.nextScale),
  );

  const baseAnchorX =
    (params.startFocalX - params.startCamera.translateX) /
    params.startCamera.scale;
  const baseAnchorY =
    (params.startFocalY - params.startCamera.translateY) /
    params.startCamera.scale;

  const translateX = params.currentFocalX - baseAnchorX * clampedScale;
  const translateY = params.currentFocalY - baseAnchorY * clampedScale;

  return clampCameraViewport(
    { scale: clampedScale, translateX, translateY },
    params.viewportWidth,
    params.viewportHeight,
  );
}

/**
 * Traço suave DESLIGADO (padrão — RF12):
 * Conecta os pontos crus com curvas quadráticas de ponto médio e pontas arredondadas.
 */
export function buildRawStrokeSvgPath(
  points: readonly StrokePointTuple[],
): string {
  if (points.length === 0) {
    return '';
  }

  const first = points[0]!;
  if (points.length === 1) {
    return `M ${first[0]} ${first[1]} L ${roundCoordinate(first[0] + 0.1)} ${first[1]}`;
  }

  if (points.length === 2) {
    const second = points[1]!;
    return `M ${first[0]} ${first[1]} L ${second[0]} ${second[1]}`;
  }

  const parts: string[] = [`M ${first[0]} ${first[1]}`];
  for (let i = 1; i < points.length - 1; i += 1) {
    const curr = points[i]!;
    const next = points[i + 1]!;
    const midX = roundCoordinate((curr[0] + next[0]) / 2);
    const midY = roundCoordinate((curr[1] + next[1]) / 2);
    parts.push(`Q ${curr[0]} ${curr[1]} ${midX} ${midY}`);
  }

  const last = points[points.length - 1]!;
  parts.push(`L ${last[0]} ${last[1]}`);
  return parts.join(' ');
}

export function hasRealPressureVariation(
  points: readonly StrokePointTuple[],
): boolean {
  if (points.length < 2) {
    return points[0] !== undefined && Math.abs(points[0][2] - 0.5) > 0.02;
  }

  let minP = 1;
  let maxP = 0;
  for (const pt of points) {
    if (pt[2] < minP) minP = pt[2];
    if (pt[2] > maxP) maxP = pt[2];
  }

  return maxP - minP > 0.02;
}

function getThinningForTool(tool: StrokeTool): number {
  switch (tool) {
    case 'brush':
      return 0.72;
    case 'pen':
      return 0.45;
    case 'pencil':
      return 0.28;
    case 'highlighter':
      return 0.05;
    case 'eraser':
      return 0; // Borracha mantém diâmetro constante exatamente onde o usuário passa
  }
}

/**
 * Traço suave LIGADO (`perfect-freehand` — RF12) ou Pincel artístico (`brush`):
 * Gera contorno poligonal preenchido sem jamais modificar os pontos crus salvos.
 */
export function buildSmoothStrokeSvgPath(stroke: AnnotationStroke): string {
  if (stroke.points.length === 0) {
    return '';
  }

  const useRealPressure = hasRealPressureVariation(stroke.points);
  const inputPoints = stroke.points.map(([x, y, p]) => [x, y, p]);

  const outline = getStroke(inputPoints, {
    size: stroke.width,
    thinning: getThinningForTool(stroke.tool),
    smoothing: stroke.tool === 'pencil' ? 0.35 : 0.58,
    streamline: stroke.tool === 'pencil' ? 0.3 : 0.5,
    simulatePressure: !useRealPressure,
  });

  if (outline.length < 3) {
    return '';
  }

  const first = outline[0]!;
  const commands: (string | number)[] = [
    'M',
    roundCoordinate(first[0]!),
    roundCoordinate(first[1]!),
    'Q',
  ];

  for (let i = 0; i < outline.length; i += 1) {
    const curr = outline[i]!;
    const next = outline[(i + 1) % outline.length]!;
    const x0 = roundCoordinate(curr[0]!);
    const y0 = roundCoordinate(curr[1]!);
    const midX = roundCoordinate((x0 + next[0]!) / 2);
    const midY = roundCoordinate((y0 + next[1]!) / 2);
    commands.push(x0, y0, midX, midY);
  }

  commands.push('Z');
  return commands.join(' ');
}

export function buildRenderableStroke(
  stroke: AnnotationStroke,
  smoothStrokeEnabled: boolean,
  fallbackLayerId: string,
): RenderableStrokeDescriptor {
  const opacity = resolveStrokeOpacity(stroke);
  const hardness = resolveStrokeHardness(stroke);
  const blurSigma = computeBlurSigmaForHardness(stroke.width, hardness);
  const isEraser = stroke.tool === 'eraser';
  const layerId = stroke.layerId ?? fallbackLayerId;

  // Quando "Traço suave" está ativado nas Configurações (ou no pincel artístico expressivo
  // com Traço suave ativo), renderiza o polígono preenchido do perfect-freehand.
  // Para a borracha, o modo stroke contínuo com StrokeCap.Round recorta exatamente
  // o cilindro de largura `stroke.width` por onde o dedo passa!
  if (smoothStrokeEnabled && !isEraser) {
    const smoothPath = buildSmoothStrokeSvgPath(stroke);
    if (smoothPath.length > 0) {
      return {
        id: stroke.id,
        layerId,
        color: stroke.color,
        opacity,
        blurSigma,
        isEraser: false,
        svgPath: smoothPath,
        mode: 'fill',
        strokeWidth: stroke.width,
        sourceStroke: stroke,
      };
    }
  }

  return {
    id: stroke.id,
    layerId,
    color: isEraser ? '#000000' : stroke.color,
    opacity,
    blurSigma,
    isEraser,
    svgPath: buildRawStrokeSvgPath(stroke.points),
    mode: 'stroke',
    strokeWidth: stroke.width,
    sourceStroke: stroke,
  };
}
