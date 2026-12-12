import { describe, expect, it } from '@jest/globals';
import {
  createEmptyStrokesPayload,
  DEFAULT_LAYER_ID,
  isValidStrokesPayloadV1,
} from '../database.types';

describe('Validação do formato JSONB annotations.strokes v1 (Sketchbook)', () => {
  it('aceita tanto o payload vazio completo com camada padrão quanto payloads legados minimalistas', () => {
    const empty = createEmptyStrokesPayload();
    expect(empty.version).toBe(1);
    expect(empty.activeLayerId).toBe(DEFAULT_LAYER_ID);
    expect(empty.layers).toHaveLength(1);
    expect(empty.strokes).toEqual([]);
    expect(isValidStrokesPayloadV1(empty)).toBe(true);

    // Retrocompatibilidade com registros anteriores à adição de layers/textos/post-its
    expect(isValidStrokesPayloadV1({ version: 1, strokes: [] })).toBe(true);
  });

  it('aceita todos os 5 instrumentos (pen, pencil, brush, highlighter, eraser), camadas, textos e post-its', () => {
    const payload = {
      version: 1,
      activeLayerId: 'layer-1',
      layers: [
        { id: 'layer-1', name: 'Rascunho', visible: true, opacity: 0.85 },
        { id: 'layer-2', name: 'Destaques', visible: false, opacity: 1 },
      ],
      strokes: [
        {
          id: 's-pen',
          layerId: 'layer-1',
          tool: 'pen',
          color: '#1D4ED8',
          width: 4.5,
          opacity: 1,
          hardness: 1,
          points: [
            [100, 200, 0.5],
            [105.5, 204.2, 0.75],
          ],
        },
        {
          id: 's-pencil',
          layerId: 'layer-1',
          tool: 'pencil',
          color: '#334155',
          width: 3,
          opacity: 0.75,
          hardness: 0.8,
          points: [[20, 30, 0.4]],
        },
        {
          id: 's-brush',
          layerId: 'layer-1',
          tool: 'brush',
          color: '#9333EA',
          width: 18,
          opacity: 0.9,
          hardness: 0.35,
          points: [[40, 60, 0.6]],
        },
        {
          id: 's-highlighter',
          layerId: 'layer-2',
          tool: 'highlighter',
          color: '#FACC15',
          width: 28,
          opacity: 0.36,
          hardness: 0.95,
          points: [[50, 80, 0.5]],
        },
        {
          id: 's-eraser',
          layerId: 'layer-1',
          tool: 'eraser',
          color: '#000000',
          width: 24,
          opacity: 1,
          hardness: 0.5,
          points: [
            [100, 200, 0.5],
            [110, 205, 0.5],
          ],
        },
      ],
      textItems: [
        {
          id: 'txt-1',
          layerId: 'layer-1',
          x: 120,
          y: 80,
          width: 420,
          height: 90,
          zIndex: 2,
          content: 'Teorema Fundamental do Cálculo',
          preset: 'title1',
          fontFamily: 'serif',
          fontSize: 48,
          textColor: '#0F172A',
          backgroundColor: 'transparent',
        },
      ],
      postItItems: [
        {
          id: 'post-1',
          layerId: 'layer-1',
          x: 300,
          y: 220,
          width: 260,
          height: 180,
          opacity: 0.85,
          zIndex: 1,
          title: 'Revisar para P2',
          content: 'Lembrar da regra da cadeia na substituição trigonométrica.',
          paperColor: '#FEF08A',
          textColor: '#1E293B',
          fontSize: 18,
          collapsed: false,
        },
      ],
    };

    expect(isValidStrokesPayloadV1(payload)).toBe(true);
  });

  it('rejeita versões desconhecidas, ferramentas inválidas, opacidade/dureza/pressão fora da faixa', () => {
    expect(isValidStrokesPayloadV1(null)).toBe(false);
    expect(isValidStrokesPayloadV1({ version: 2, strokes: [] })).toBe(false);

    // Ferramenta inexistente
    expect(
      isValidStrokesPayloadV1({
        version: 1,
        strokes: [
          {
            id: '1',
            tool: 'spray_invalido',
            color: '#000000',
            width: 4,
            points: [[10, 10, 0.5]],
          },
        ],
      }),
    ).toBe(false);

    // Pressão > 1
    expect(
      isValidStrokesPayloadV1({
        version: 1,
        strokes: [
          {
            id: '1',
            tool: 'pen',
            color: '#000000',
            width: 4,
            points: [[10, 10, 1.5]],
          },
        ],
      }),
    ).toBe(false);

    // Opacidade de camada > 1
    expect(
      isValidStrokesPayloadV1({
        version: 1,
        layers: [{ id: 'l1', name: 'Camada', visible: true, opacity: 1.4 }],
        strokes: [],
      }),
    ).toBe(false);

    // Preset de texto desconhecido
    expect(
      isValidStrokesPayloadV1({
        version: 1,
        strokes: [],
        textItems: [
          {
            id: 't1',
            layerId: 'l1',
            x: 10,
            y: 10,
            content: 'Oi',
            preset: 'heading99',
            fontFamily: 'sans',
            fontSize: 20,
            textColor: '#000',
            backgroundColor: 'transparent',
          },
        ],
      }),
    ).toBe(false);
  });
});
