import { describe, expect, it } from '@jest/globals';
import {
  createEmptyStrokesPayload,
  isValidStrokesPayloadV1,
} from '../database.types';

describe('Validação do formato JSONB annotations.strokes v1', () => {
  it('aceita um payload vazio recém-criado', () => {
    const empty = createEmptyStrokesPayload();
    expect(empty).toEqual({ version: 1, strokes: [] });
    expect(isValidStrokesPayloadV1(empty)).toBe(true);
  });

  it('aceita traços válidos de caneta e marca-texto com pontos [x, y, pressure]', () => {
    const payload = {
      version: 1,
      strokes: [
        {
          id: 'b2b4a5d6-1111-4222-8333-444455556666',
          tool: 'pen',
          color: '#1D4ED8',
          width: 4,
          points: [
            [100, 200, 0.5],
            [105.5, 204.2, 0.75],
          ],
        },
        {
          id: 'c3c5b6e7-1111-4222-8333-444455556666',
          tool: 'highlighter',
          color: '#FACC15',
          width: 16,
          points: [[50, 80, 0.5]],
        },
      ],
    };

    expect(isValidStrokesPayloadV1(payload)).toBe(true);
  });

  it('rejeita versões desconhecidas, ferramentas inválidas ou pressão fora de [0, 1]', () => {
    expect(isValidStrokesPayloadV1(null)).toBe(false);
    expect(isValidStrokesPayloadV1({ version: 2, strokes: [] })).toBe(false);
    expect(
      isValidStrokesPayloadV1({
        version: 1,
        strokes: [
          {
            id: '1',
            tool: 'eraser', // borracha remove traços, nunca é persistida como traço
            color: '#000000',
            width: 4,
            points: [[10, 10, 0.5]],
          },
        ],
      }),
    ).toBe(false);
    expect(
      isValidStrokesPayloadV1({
        version: 1,
        strokes: [
          {
            id: '1',
            tool: 'pen',
            color: '#000000',
            width: 4,
            points: [[10, 10, 1.5]], // pressão > 1 inválida
          },
        ],
      }),
    ).toBe(false);
  });
});
