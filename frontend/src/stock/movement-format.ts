import { formatQuantity } from '../api/quantity';
import type { SupplyMovementItem } from '../api/types';

const MOVEMENT_DATE_TIME = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'America/Sao_Paulo',
});

/**
 * Data e hora do movimento no fuso da lanchonete (Brasília).
 *
 * @example formatMovementDateTime('2026-11-05T23:15:00Z') // '05/11/2026 20:15'
 */
export function formatMovementDateTime(iso: string): string {
  return MOVEMENT_DATE_TIME.format(new Date(iso)).replace(', ', ' ');
}

/**
 * Formata quantidade de movimento sempre com sinal explícito (+ ou −).
 *
 * @example formatMovementQuantity('10') // '+10'
 * @example formatMovementQuantity('-2.5') // '-2,5'
 */
export function formatMovementQuantity(quantity: string): string {
  if (quantity === '0') return '0';
  if (quantity.startsWith('-')) return `-${formatQuantity(quantity.slice(1))}`;
  return `+${formatQuantity(quantity)}`;
}

/**
 * Formata a célula Quantidade de uma movimentação; conferência sem diferença mostra '—'.
 *
 * @example formatMovementCellQuantity({ kind: 'CHECK', quantity: '0' }, 'un') // '—'
 */
export function formatMovementCellQuantity(
  item: Pick<SupplyMovementItem, 'kind' | 'quantity'>,
  unit: string,
): string {
  if (item.kind === 'CHECK') return '—';
  return `${formatMovementQuantity(item.quantity)} ${unit}`;
}

/**
 * Formata o ajuste de contagem do período (+ para sobra, − para baixa, 0 para estável).
 *
 * @example formatAdjustedQuantity('-1.5') // '-1,5'
 */
export function formatAdjustedQuantity(quantity: string): string {
  return formatMovementQuantity(quantity);
}
