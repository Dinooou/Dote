import { describe, expect, it } from '@jest/globals';
import {
  type AnnotationStroke,
  DEFAULT_LAYER_ID,
} from '@/core/supabase/database.types';
import { hexToHsv, hsvToHex, normalizeHexColor } from '../color-utils';
import {
  appendStrokeToHistory,
  commitDocumentChange,
  createAnnotationHistory,
  redoAnnotationHistory,
  serializeDocumentToPayload,
  undoAnnotationHistory,
} from '../history';
import {
  buildRenderableStroke,
  computeBlurSigmaForHardness,
  computeContainRect,
  hasRealPressureVariation,
  imageToScreenPoint,
  normalizeStylusPressure,
  screenToImagePoint,
  zoomCameraAroundPoint,
} from '../stroke-geometry';
import { DEFAULT_BRUSH_SETTINGS } from '../types';

const SAMPLE_STROKE: AnnotationStroke = {
  id: 'stroke-1',
  tool: 'pen',
  color: '#1D4ED8',
  width: 10,
  opacity: 0.9,
  hardness: 1,
  points: [
    [100, 120, 0.5],
    [140, 150, 0.5],
    [190, 185, 0.5],
    [230, 210, 0.5],
  ],
};

describe('Geometria do Canvas, Dureza, Borracha Real e "Traço suave" (RF05, RF06, RF12, RNF09)', () => {
  it('converte coordenadas bidirecionalmente (tela <-> imagem) respeitando contain + zoom + pan (ADR 0003)', () => {
    const contain = computeContainRect(400, 800, 1500, 2000);
    expect(contain.offsetX).toBeCloseTo(0, 3);
    expect(contain.offsetY).toBeCloseTo(133.333, 2);

    const unzoomedCamera = { scale: 1, translateX: 0, translateY: 0 };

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

    const outsideTop = screenToImagePoint({
      screenX: 200,
      screenY: 20,
      camera: unzoomedCamera,
      contain,
      imageWidth: 1500,
      imageHeight: 2000,
    });
    expect(outsideTop.isInsideImage).toBe(false);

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

    // Verifica ida e volta exata (image -> screen -> image) usada para posicionar Textos e Post-its
    const projected = imageToScreenPoint({
      imageX: 640,
      imageY: 920,
      camera: zoomedCamera,
      contain,
    });
    const roundTrip = screenToImagePoint({
      screenX: projected.screenX,
      screenY: projected.screenY,
      camera: zoomedCamera,
      contain,
      imageWidth: 1500,
      imageHeight: 2000,
    });

    expect(roundTrip.x).toBeCloseTo(640, 1);
    expect(roundTrip.y).toBeCloseTo(920, 1);
  });

  it('alterna entre renderização crua e perfect-freehand SEM mutar pontos salvos e preserva modo dstOut na borracha', () => {
    const originalSnapshot = JSON.stringify(SAMPLE_STROKE);

    const rawDesc = buildRenderableStroke(SAMPLE_STROKE, false, 'layer-1');
    expect(rawDesc.mode).toBe('stroke');
    expect(rawDesc.isEraser).toBe(false);
    expect(rawDesc.opacity).toBe(0.9);
    expect(rawDesc.blurSigma).toBe(0);
    expect(rawDesc.layerId).toBe('layer-1');
    expect(rawDesc.svgPath).toContain('M 100 120');

    const smoothDesc = buildRenderableStroke(SAMPLE_STROKE, true, 'layer-1');
    expect(smoothDesc.mode).toBe('fill');
    expect(smoothDesc.svgPath.endsWith('Z')).toBe(true);
    expect(smoothDesc.svgPath).not.toBe(rawDesc.svgPath);

    // Imutabilidade estrita (RF06 e RNF09)
    expect(JSON.stringify(SAMPLE_STROKE)).toBe(originalSnapshot);

    // Borracha real (recorte localizado dstOut) sempre usa modo 'stroke' cilíndrico onde ela passa
    const eraserStroke: AnnotationStroke = {
      ...SAMPLE_STROKE,
      id: 'eraser-1',
      tool: 'eraser',
      width: 24,
      hardness: 0.4,
      opacity: 0.8,
    };
    const eraserDesc = buildRenderableStroke(eraserStroke, true, 'layer-1');
    expect(eraserDesc.isEraser).toBe(true);
    expect(eraserDesc.mode).toBe('stroke');
    expect(eraserDesc.opacity).toBe(0.8);
    expect(eraserDesc.blurSigma).toBeGreaterThan(0);

    // Marca-texto sem opacidade explícita herda a opacidade padrão do instrumento
    const legacyHighlighter: AnnotationStroke = {
      id: 'hl-legacy',
      tool: 'highlighter',
      color: '#FACC15',
      width: 28,
      points: SAMPLE_STROKE.points,
    };
    const hlDesc = buildRenderableStroke(legacyHighlighter, false, 'layer-1');
    expect(hlDesc.opacity).toBe(DEFAULT_BRUSH_SETTINGS.highlighter.opacity);
  });

  it('calcula sigma de desfoque Gaussiano proporcional à maciez (1 - dureza) do pincel', () => {
    expect(computeBlurSigmaForHardness(20, 1)).toBe(0);
    expect(computeBlurSigmaForHardness(20, 0.99)).toBe(0);
    const mediumBlur = computeBlurSigmaForHardness(20, 0.5);
    const softBlur = computeBlurSigmaForHardness(20, 0);
    expect(mediumBlur).toBeGreaterThan(0);
    expect(softBlur).toBeGreaterThan(mediumBlur);
  });

  it('detecta variação real de pressão de stylus vs. pressão constante de dedo/mouse', () => {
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
});

describe('Conversão de Cores HSV <-> HEX da Matriz Sketchbook (color-utils.ts)', () => {
  it('normaliza códigos hexadecimais de 3 e 6 dígitos e faz ida-e-volta HSV sem deriva', () => {
    expect(normalizeHexColor('abc')).toBe('#AABBCC');
    expect(normalizeHexColor('#1d4ed8')).toBe('#1D4ED8');
    expect(normalizeHexColor('invalido')).toBeNull();

    // Vermelho puro, Verde puro, Azul puro, Branco e Preto
    expect(hsvToHex(0, 1, 1)).toBe('#FF0000');
    expect(hsvToHex(120, 1, 1)).toBe('#00FF00');
    expect(hsvToHex(240, 1, 1)).toBe('#0000FF');
    expect(hsvToHex(0, 0, 1)).toBe('#FFFFFF');
    expect(hsvToHex(0, 0, 0)).toBe('#000000');

    const hsv = hexToHsv('#1D4ED8');
    const roundTripHex = hsvToHex(hsv.h, hsv.s, hsv.v);
    expect(roundTripHex).toBe('#1D4ED8');
  });
});

describe('Histórico Completo do Documento: Camadas, Traços, Textos e Post-its (history.ts)', () => {
  it('normaliza payloads legados atribuindo camada padrão e suporta Desfazer/Refazer em todo o documento', () => {
    // Registro legado sem `layers`
    let h = createAnnotationHistory({
      version: 1,
      strokes: [{ ...SAMPLE_STROKE, id: 'legacy-1' }],
    });

    expect(h.present.layers).toHaveLength(1);
    expect(h.present.activeLayerId).toBe(DEFAULT_LAYER_ID);
    expect(h.present.strokes[0]?.layerId).toBe(DEFAULT_LAYER_ID);

    // 1. Adiciona nova camada com 70% de opacidade
    h = commitDocumentChange(h, (doc) => ({
      ...doc,
      layers: [
        ...doc.layers,
        { id: 'layer-2', name: 'Camada 2', visible: true, opacity: 0.7 },
      ],
      activeLayerId: 'layer-2',
    }));

    // 2. Desenha um traço de borracha na Camada 2
    const eraserStroke: AnnotationStroke = {
      ...SAMPLE_STROKE,
      id: 'eraser-stroke',
      tool: 'eraser',
    };
    h = appendStrokeToHistory(h, eraserStroke);
    expect(h.present.strokes).toHaveLength(2);
    expect(h.present.strokes[1]?.layerId).toBe('layer-2');

    // 3. Adiciona um Post-it na Camada 2
    h = commitDocumentChange(h, (doc) => ({
      ...doc,
      postItItems: [
        ...doc.postItItems,
        {
          id: 'p1',
          layerId: doc.activeLayerId,
          x: 80,
          y: 90,
          width: 240,
          title: 'Lembrete',
          content: 'Revisar integral por partes',
          paperColor: '#FEF08A',
          textColor: '#1E293B',
          fontSize: 18,
          collapsed: false,
        },
      ],
    }));
    expect(h.present.postItItems).toHaveLength(1);

    // Desfazer remove o Post-it mantendo o traço da borracha
    h = undoAnnotationHistory(h);
    expect(h.present.postItItems).toHaveLength(0);
    expect(h.present.strokes).toHaveLength(2);

    // Desfazer mais uma vez remove o traço da borracha
    h = undoAnnotationHistory(h);
    expect(h.present.strokes).toHaveLength(1);

    // Refazer restaura o traço da borracha
    h = redoAnnotationHistory(h);
    expect(h.present.strokes).toHaveLength(2);

    // Serialização mantém version: 1 compatível com o PostgreSQL
    const payload = serializeDocumentToPayload(h.present);
    expect(payload.version).toBe(1);
    expect(payload.layers).toHaveLength(2);
  });
});
