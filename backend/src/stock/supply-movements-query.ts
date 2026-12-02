import { BadRequestException } from '@nestjs/common';
import { toBusinessDate } from '../closing/business-date.js';
import { describeReceived } from '../common/received-value.js';
import {
  signedQuantityFromMilli,
  type GroupedStockMovement,
  type StockMovementTotals,
  type StockMovementsQuery,
  type SupplyMovementItem,
  type SupplyMovementKind,
} from './supply-movements.js';

const VALID_KINDS: readonly SupplyMovementKind[] = [
  'ENTRY',
  'COUNT',
  'REVERSAL',
  'SALE',
  'SALE_RETURN',
  'CHECK',
];

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isInPeriod(
  createdAt: Date,
  period: { from?: string; to?: string },
  timeZone: string,
): boolean {
  const dateKey = toBusinessDate(createdAt, timeZone);
  if (period.from && dateKey < period.from) return false;
  if (period.to && dateKey > period.to) return false;
  return true;
}

/**
 * Totalizadores do período: entrou (entradas − estornos), vendeu (vendas − devoluções) e
 * ajustou (saldo das contagens).
 *
 * @example calculatePeriodTotals(grouped, { from: '2026-09-01', to: '2026-09-30' }, 'America/Sao_Paulo')
 */
export function calculatePeriodTotals(
  grouped: GroupedStockMovement[],
  period: { from?: string; to?: string },
  timeZone: string,
): StockMovementTotals {
  let enteredMilli = 0;
  let soldMilli = 0;
  let adjustedMilli = 0;
  for (const op of grouped) {
    if (!isInPeriod(op.createdAt, period, timeZone)) continue;
    if (op.kind === 'ENTRY' || op.kind === 'REVERSAL')
      enteredMilli += op.quantityMilli;
    if (op.kind === 'SALE' || op.kind === 'SALE_RETURN')
      soldMilli -= op.quantityMilli;
    if (op.kind === 'COUNT') adjustedMilli += op.quantityMilli;
  }
  return {
    entered: signedQuantityFromMilli(enteredMilli),
    sold: signedQuantityFromMilli(soldMilli),
    adjusted: signedQuantityFromMilli(adjustedMilli),
  };
}

/**
 * Filtra as movimentações por período e tipo, devolvendo as mais recentes primeiro.
 *
 * @example filterMovements(items, grouped, { kind: 'ENTRY' }, 'America/Sao_Paulo')
 */
export function filterMovements(
  items: SupplyMovementItem[],
  entries: readonly { createdAt: Date }[],
  query: StockMovementsQuery,
  timeZone: string,
): SupplyMovementItem[] {
  const filtered: SupplyMovementItem[] = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!isInPeriod(entries[i].createdAt, query, timeZone)) continue;
    if (query.kind && item.kind !== query.kind) continue;
    filtered.push(item);
  }
  return filtered.reverse();
}

function parseOptionalDateParam(
  raw: unknown,
  name: string,
): string | undefined {
  if (raw === undefined || raw === '') return undefined;
  if (typeof raw !== 'string') {
    throw new BadRequestException(
      `Parâmetro "${name}" inválido: recebido ${describeReceived(raw)}, esperado data no formato YYYY-MM-DD (ex.: 2026-09-22)`,
    );
  }
  const parsed = new Date(`${raw}T00:00:00Z`);
  if (
    !ISO_DATE_PATTERN.test(raw) ||
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== raw
  ) {
    throw new BadRequestException(
      `Parâmetro "${name}" inválido: recebido "${raw}", esperado data no formato YYYY-MM-DD (ex.: 2026-09-22)`,
    );
  }
  return raw;
}

function parseOptionalKindParam(raw: unknown): SupplyMovementKind | undefined {
  if (raw === undefined || raw === '') return undefined;
  if (
    typeof raw === 'string' &&
    (VALID_KINDS as readonly string[]).includes(raw)
  ) {
    return raw as SupplyMovementKind;
  }
  throw new BadRequestException(
    `Tipo de movimento inválido: recebido ${describeReceived(raw)}, esperado um de ${VALID_KINDS.join(', ')}`,
  );
}

/**
 * Valida parâmetros de consulta de movimentações de um insumo.
 *
 * @example parseMovementsQuery({ from: '2026-09-01', kind: 'ENTRY' })
 */
export function parseMovementsQuery(raw: {
  from?: unknown;
  to?: unknown;
  kind?: unknown;
}): StockMovementsQuery {
  const from = parseOptionalDateParam(raw.from, 'from');
  const to = parseOptionalDateParam(raw.to, 'to');
  if (from && to && from > to) {
    throw new BadRequestException(
      `Intervalo de datas inválido: "from" (${from}) é posterior a "to" (${to}); esperado from <= to`,
    );
  }
  const kind = parseOptionalKindParam(raw.kind);
  return { from, to, kind };
}
