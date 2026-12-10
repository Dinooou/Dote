import { describe, expect, it } from '@jest/globals';
import {
  formatExactDateTime,
  formatLastModifiedLabel,
  formatRelativeTimeShort,
} from '../relative-time';

describe('Formatação de tempo relativo e data exata em pt-BR (RF11)', () => {
  const baseNow = new Date('2026-12-10T18:30:00.000Z');

  it('exibe "Última alteração agora mesmo" quando a diferença é menor que 1 minuto', () => {
    expect(formatLastModifiedLabel('2026-12-10T18:30:00.000Z', baseNow)).toBe(
      'Última alteração agora mesmo',
    );
    expect(formatLastModifiedLabel('2026-12-10T18:29:01.000Z', baseNow)).toBe(
      'Última alteração agora mesmo',
    );
    // Pequeno adiantamento de relógio (ex.: 3s no futuro) também cai em "agora mesmo"
    expect(formatRelativeTimeShort('2026-12-10T18:30:03.000Z', baseNow)).toBe(
      'agora mesmo',
    );
  });

  it('exibe "Última alteração há 1 minuto" a partir de 60s até 119s (arredondamento floor)', () => {
    expect(formatLastModifiedLabel('2026-12-10T18:29:00.000Z', baseNow)).toBe(
      'Última alteração há 1 minuto',
    );
    expect(formatLastModifiedLabel('2026-12-10T18:28:10.000Z', baseNow)).toBe(
      'Última alteração há 1 minuto',
    );
  });

  it('formata minutos, horas e dias no plural em português do Brasil', () => {
    expect(formatLastModifiedLabel('2026-12-10T18:25:00.000Z', baseNow)).toBe(
      'Última alteração há 5 minutos',
    );
    expect(formatLastModifiedLabel('2026-12-10T15:30:00.000Z', baseNow)).toBe(
      'Última alteração há 3 horas',
    );
    expect(formatLastModifiedLabel('2026-12-08T18:30:00.000Z', baseNow)).toBe(
      'Última alteração há 2 dias',
    );
  });

  it('formata data e hora exatas para o toque longo no padrão brasileiro', () => {
    const localDate = new Date(2026, 11, 10, 18, 5, 9); // 10/12/2026 18:05:09 local
    expect(formatExactDateTime(localDate)).toBe('10/12/2026 às 18:05:09');
  });

  it('lança erro claro quando recebe string de data inválida', () => {
    expect(() => formatLastModifiedLabel('data-invalida', baseNow)).toThrow(
      /Data inválida/,
    );
  });
});
