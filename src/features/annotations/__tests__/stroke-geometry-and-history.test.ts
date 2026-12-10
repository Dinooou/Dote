import { describe, expect, it } from '@jest/globals';
import type { AnnotationStroke } from '@/core/supabase/database.types';
import {
  appendStrokeToHistory,
  createAnnotationHistory,
  eraseStrokeFromHistory,
  redoAnnotationHistory,
  undoAnnotationHistory,
} from '../history';
import {
  buildRenderableStroke,
  computeContainRect,
  findTopmostHitStrokeId,
  hasRealPressureVariation,
  normalizeStylusPressure,
  screenToImagePoint,
  zoomCameraAroundPoint,
} from '../stroke-geometry';
import { HIGHLIGHTER_OPACITY } from '../types';

const SAMPLE_STROKE: AnnotationStroke = {
  id: 'stroke-1',
  tool: 'pen',
  color: '#1D4ED8',
  width: 8,
  points: [
    [100, 120, 0.5],
    [140, 150, 0.5],
    [190, 185, 0.5],
    [230, 210, 0.5],
  ],
};

describe('Geometria do Canvas, Coordenadas e Renderização "Traço suave" (RF05, RF06, RF12, RNF09)', () => {
  it('mapeia coordenadas da tela para pixels da imagem base respeitando contain + zoom + pan (ADR 0003)', () => {
    // Viewport 400 x 800, imagem 1500 x 2000 -> fitScale = min(400/1500, 800/2000) = 400/1500 = 0.266666...
    // drawWidth = 400, drawHeight = 533.333..., offsetX = 0, offsetY = 133.333...
    const contain = computeContainRect(400, 800, 1500, 2000);
    expect(contain.offsetX).toBeCloseTo(0, 3);
    expect(contain.offsetY).toBeCloseTo(133.333, 2);

    const unzoomedCamera = { scale: 1, translateX: 0, translateY: 0 };

    // Canto superior esquerdo da imagem na tela -> (0, 0) na imagem
    const topLeft = screenToImagePoint({
      screenX: contain.offsetX,
      screenY: contain.offsetY,
      camera: unzoomedCamera,
      contain,
      imageWidth: 1500,
      imageHeight: 2000,
    });
    expect(topLeft.isInsideImage).toBe(true);
    expect(topLeft.x).toBeCloseTo(0, 1);
    expect(topLeft.y).toBeCloseTo(0, 1);

    // Toque na margem preta acima da imagem -> isInsideImage = false
    const outsideTop = screenToImagePoint({
      screenX: 200,
      screenY: 20,
      camera: unzoomedCamera,
      contain,
      imageWidth: 1500,
      imageHeight: 2000,
    });
    expect(outsideTop.isInsideImage).toBe(false);

    // Zoom de 2.5x focado no centro da tela (200, 400): o pixel da imagem sob (200, 400) permanece fixo!
    const beforeZoom = screenToImagePoint({
      screenX: 200,
      screenY: 400,
      camera: unzoomedCamera,
      contain,
      imageWidth: 1500,
      imageHeight: 2000,
    });

    const zoomedCamera = zoomCameraAroundPoint({
      startCamera: unzoomedCamera,
      nextScale: 2.5,
      startFocalX: 200,
      startFocalY: 400,
      currentFocalX: 200,
      currentFocalY: 400,
      viewportWidth: 400,
      viewportHeight: 800,
    });

    const afterZoom = screenToImagePoint({
      screenX: 200,
      screenY: 400,
      camera: zoomedCamera,
      contain,
      imageWidth: 1500,
      imageHeight: 2000,
    });

    expect(afterZoom.x).toBeCloseTo(beforeZoom.x, 1);
    expect(afterZoom.y).toBeCloseTo(beforeZoom.y, 1);
  });

  it('alterna entre renderização crua (stroke) e perfect-freehand (fill) SEM alterar os pontos salvos', () => {
    const originalSnapshot = JSON.stringify(SAMPLE_STROKE);

    const rawDesc = buildRenderableStroke(SAMPLE_STROKE, false);
    expect(rawDesc.mode).toBe('stroke');
    expect(rawDesc.opacity).toBe(1);
    expect(rawDesc.svgPath).toContain('M 100 120');

    const smoothDesc = buildRenderableStroke(SAMPLE_STROKE, true);
    expect(smoothDesc.mode).toBe('fill');
    expect(smoothDesc.svgPath.endsWith('Z')).toBe(true);
    expect(smoothDesc.svgPath).not.toBe(rawDesc.svgPath);

    // Garantia estrita de imutabilidade (RF06 e RNF09)
    expect(JSON.stringify(SAMPLE_STROKE)).toBe(originalSnapshot);

    // Marca-texto usa opacidade semitransparente
    const highlighterDesc = buildRenderableStroke(
      { ...SAMPLE_STROKE, tool: 'highlighter' },
      false,
    );
    expect(highlighterDesc.opacity).toBe(HIGHLIGHTER_OPACITY);
  });

  it('detecta pressão real de caneta stylus vs. pressão padrão de dedo/mouse', () => {
    expect(normalizeStylusPressure(undefined)).toBe(0.5);
    expect(normalizeStylusPressure(0)).toBe(0.5);
    expect(normalizeStylusPressure(0.82)).toBe(0.82);

    expect(hasRealPressureVariation(SAMPLE_STROKE.points)).toBe(false);
    expect(
      hasRealPressureVariation([
        [10, 10, 0.22],
        [20, 20, 0.68],
      ]),
    ).toBe(true);
  });

  it('encontra o traço inteiro mais ao topo ao passar a borracha (RF05)', () => {
    const bottomStroke: AnnotationStroke = {
      id: 'fundo',
      tool: 'pen',
      color: '#000000',
      width: 6,
      points: [
        [50, 100, 0.5],
        [250, 100, 0.5],
      ],
    };
    const topStroke: AnnotationStroke = {
      id: 'topo',
      tool: 'highlighter',
      color: '#FACC15',
      width: 24,
      points: [
        [150, 40, 0.5],
        [150, 180, 0.5],
      ],
    };

    const strokes = [bottomStroke, topStroke];

    // No cruzamento (150, 100), apaga primeiro o traço do topo
    expect(
      findTopmostHitStrokeId({
        strokes,
        imageX: 150,
        imageY: 100,
        eraserRadiusImagePx: 10,
      }),
    ).toBe('topo');

    // Em (70, 104), próximo apenas do traço de fundo, apaga o de fundo
    expect(
      findTopmostHitStrokeId({
        strokes,
        imageX: 70,
        imageY: 104,
        eraserRadiusImagePx: 10,
      }),
    ).toBe('fundo');

    // Longe de ambos -> null
    expect(
      findTopmostHitStrokeId({
        strokes,
        imageX: 500,
        imageY: 500,
        eraserRadiusImagePx: 12,
      }),
    ).toBeNull();
  });
});

describe('Pilha de Comandos Desfazer / Refazer na sessão de edição (history.ts)', () => {
  it('suporta adicionar traços, apagar com borracha, desfazer exclusão e refazer', () => {
    const s1: AnnotationStroke = { ...SAMPLE_STROKE, id: 's1' };
    const s2: AnnotationStroke = { ...SAMPLE_STROKE, id: 's2' };

    let h = createAnnotationHistory([]);
    h = appendStrokeToHistory(h, s1);
    h = appendStrokeToHistory(h, s2);
    expect(h.present.map((s) => s.id)).toEqual(['s1', 's2']);

    // Apaga s1 com a borracha
    const erased = eraseStrokeFromHistory(h, 's1');
    expect(erased.didErase).toBe(true);
    h = erased.nextState;
    expect(h.present.map((s) => s.id)).toEqual(['s2']);

    // Desfazer restaura s1!
    h = undoAnnotationHistory(h);
    expect(h.present.map((s) => s.id)).toEqual(['s1', 's2']);

    // Refazer reaplica a exclusão de s1
    h = redoAnnotationHistory(h);
    expect(h.present.map((s) => s.id)).toEqual(['s2']);

    // Novo traço limpa a pilha de redo
    const s3: AnnotationStroke = { ...SAMPLE_STROKE, id: 's3' };
    h = appendStrokeToHistory(h, s3);
    expect(h.redoStack).toHaveLength(0);
    expect(h.present.map((s) => s.id)).toEqual(['s2', 's3']);
  });
});
