import { getStroke } from 'perfect-freehand';
import type {
  AnnotationStroke,
  StrokePointTuple,
} from '@/core/supabase/database.types';
import {
  type CameraViewportState,
  HIGHLIGHTER_OPACITY,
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
 * Converte uma coordenada de toque na tela `(screenX, screenY)` para coordenadas em
 * pixels da imagem base `(0..imageWidth, 0..imageHeight)` aplicando a inversa exata
 * da câmera (zoom + pan) e do ajuste `contain` (ADR 0003).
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

/**
 * Mantém a câmera dentro de limites confortáveis para evitar que a imagem suma da tela.
 */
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

  // Permite uma margem extra leve de 25% da tela para estudar cantos confortavelmente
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

/**
 * Calcula o novo estado da câmera ao fazer zoom em torno de um ponto focal na tela
 * (centro entre dois dedos na pinça ou cursor do mouse).
 */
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
 * Conecta os pontos crus com segmentos/curvas suaves de ponto médio e pontas arredondadas,
 * sem alterar os pontos armazenados.
 */
export function buildRawStrokeSvgPath(
  points: readonly StrokePointTuple[],
): string {
  if (points.length === 0) {
    return '';
  }

  const first = points[0]!;
  if (points.length === 1) {
    // Pequeno deslocamento para que StrokeCap.Round desenhe um ponto circular visível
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

/**
 * Detecta se a sequência de pontos contém variação real de pressão vinda de uma caneta stylus.
 */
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

/**
 * Traço suave LIGADO (RF12 — `perfect-freehand`):
 * Passa os mesmos pontos crus por `getStroke` e gera um contorno SVG fechado (`style="fill"`).
 * Nunca modifica o array `stroke.points` original!
 */
export function buildSmoothStrokeSvgPath(stroke: AnnotationStroke): string {
  if (stroke.points.length === 0) {
    return '';
  }

  const useRealPressure = hasRealPressureVariation(stroke.points);
  const inputPoints = stroke.points.map(([x, y, p]) => [x, y, p]);

  const outline = getStroke(inputPoints, {
    size: stroke.width,
    thinning: stroke.tool === 'highlighter' ? 0.08 : 0.45,
    smoothing: 0.55,
    streamline: 0.5,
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

/**
 * Prepara o descritor de renderização de um traço para o Skia de acordo com a
 * preferência local `smoothStrokeEnabled`, sem jamais alterar `stroke`.
 */
export function buildRenderableStroke(
  stroke: AnnotationStroke,
  smoothStrokeEnabled: boolean,
): RenderableStrokeDescriptor {
  const opacity = stroke.tool === 'highlighter' ? HIGHLIGHTER_OPACITY : 1;

  if (smoothStrokeEnabled) {
    const smoothPath = buildSmoothStrokeSvgPath(stroke);
    if (smoothPath.length > 0) {
      return {
        id: stroke.id,
        color: stroke.color,
        opacity,
        svgPath: smoothPath,
        mode: 'fill',
        strokeWidth: stroke.width,
        sourceStroke: stroke,
      };
    }
  }

  return {
    id: stroke.id,
    color: stroke.color,
    opacity,
    svgPath: buildRawStrokeSvgPath(stroke.points),
    mode: 'stroke',
    strokeWidth: stroke.width,
    sourceStroke: stroke,
  };
}

/**
 * Distância euclidiana ao quadrado entre um ponto `(px, py)` e o segmento `[ax, ay] - [bx, by]`.
 */
export function distanceSquaredToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;

  if (lenSq === 0) {
    const ex = px - ax;
    const ey = py - ay;
    return ex * ex + ey * ey;
  }

  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const projX = ax + t * dx;
  const projY = ay + t * dy;
  const distX = px - projX;
  const distY = py - projY;
  return distX * distX + distY * distY;
}

/**
 * Borracha de traço inteiro (RF05):
 * Localiza o ID do traço mais recente (do topo para baixo) tocado pelas coordenadas
 * `(imageX, imageY)` dentro de um raio de tolerância `eraserRadiusImagePx`.
 */
export function findTopmostHitStrokeId(params: {
  strokes: readonly AnnotationStroke[];
  imageX: number;
  imageY: number;
  eraserRadiusImagePx: number;
}): string | null {
  const { strokes, imageX, imageY, eraserRadiusImagePx } = params;

  for (let idx = strokes.length - 1; idx >= 0; idx -= 1) {
    const stroke = strokes[idx];
    if (!stroke || stroke.points.length === 0) {
      continue;
    }

    const threshold = Math.max(4, eraserRadiusImagePx) + stroke.width / 2;
    const thresholdSq = threshold * threshold;

    if (stroke.points.length === 1) {
      const p0 = stroke.points[0]!;
      const dSq = distanceSquaredToSegment(
        imageX,
        imageY,
        p0[0],
        p0[1],
        p0[0],
        p0[1],
      );
      if (dSq <= thresholdSq) {
        return stroke.id;
      }
      continue;
    }

    for (let i = 0; i < stroke.points.length - 1; i += 1) {
      const a = stroke.points[i]!;
      const b = stroke.points[i + 1]!;
      const dSq = distanceSquaredToSegment(
        imageX,
        imageY,
        a[0],
        a[1],
        b[0],
        b[1],
      );
      if (dSq <= thresholdSq) {
        return stroke.id;
      }
    }
  }

  return null;
}
