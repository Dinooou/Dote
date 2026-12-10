import { format, formatDistanceToNowStrict, isValid, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';

const ONE_MINUTE_MS = 60_000;

function toValidDate(input: string | Date): Date {
  const parsed = typeof input === 'string' ? parseISO(input) : input;
  if (!isValid(parsed)) {
    throw new Error(`Data inválida fornecida para formatação: ${String(input)}`);
  }
  return parsed;
}

/**
 * Retorna apenas o trecho relativo em português do Brasil:
 * - Abaixo de 1 minuto (inclusive pequenas diferenças de relógio): `"agora mesmo"`
 * - 1 minuto ou mais: `"há 1 minuto"`, `"há 2 horas"`, `"há 3 dias"`, etc.
 */
export function formatRelativeTimeShort(
  targetInput: string | Date,
  now: Date = new Date(),
): string {
  const target = toValidDate(targetInput);
  const diffMs = now.getTime() - target.getTime();

  if (diffMs < ONE_MINUTE_MS) {
    return 'agora mesmo';
  }

  // `formatDistanceToNowStrict` compara contra `new Date()` internamente; para permitir
  // determinismo total em testes unitários e no ticker de 30-60s, deslocamos a data alvo
  // pela diferença entre o relógio real e o `now` informado.
  const systemNowMs = Date.now();
  const adjustedTarget = new Date(systemNowMs - diffMs);

  return formatDistanceToNowStrict(adjustedTarget, {
    locale: ptBR,
    addSuffix: true,
    roundingMethod: 'floor',
  });
}

/**
 * Formata o rótulo completo exigido pelo RF11:
 * - `"Última alteração agora mesmo"` (< 1 minuto)
 * - `"Última alteração há 1 minuto"` (>= 1 minuto)
 */
export function formatLastModifiedLabel(
  targetInput: string | Date,
  now: Date = new Date(),
): string {
  return `Última alteração ${formatRelativeTimeShort(targetInput, now)}`;
}

/**
 * Formata a data e a hora exatas em português do Brasil para exibição
 * ao realizar toque longo em uma pasta ou imagem (RF11).
 * Exemplo: `"10/12/2026 às 18:30:45"`
 */
export function formatExactDateTime(targetInput: string | Date): string {
  const target = toValidDate(targetInput);
  return format(target, "dd/MM/yyyy 'às' HH:mm:ss", { locale: ptBR });
}
