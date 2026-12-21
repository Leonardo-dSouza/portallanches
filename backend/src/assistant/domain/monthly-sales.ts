import { formatCents, toCents } from '../../common/money.js';
import type { MonthRow, MonthTotal } from '../contracts/answer-parts.js';
import { ToolInputError } from '../contracts/tool-input-error.js';
import { monthRange, shiftMonth } from './periods.js';

/** Teto da série (risco 15): 13 relatórios mensais já pesam no note; o resto fica de fora com aviso. */
export const MAX_MONTHS = 13;
/** Sem intervalo pedido: os últimos 6 meses, contando o atual. */
const DEFAULT_MONTHS = 6;

export type MonthsInput = {
  deMes?: string;
  ateMes?: string;
  desdeOInicio?: boolean;
};

export type RequestedMonths = { months: string[]; clamped: boolean };

function monthsBetween(from: string, to: string): string[] {
  const months: string[] = [];
  for (let month = from; month <= to; month = shiftMonth(month, 1)) {
    months.push(month);
  }
  return months;
}

function firstMonthOf(
  input: MonthsInput,
  until: string,
  today: string,
  firstSaleDate: string | null,
): string {
  if (!input.desdeOInicio) {
    return input.deMes ?? shiftMonth(until, 1 - DEFAULT_MONTHS);
  }
  if (firstSaleDate === null) {
    throw new ToolInputError(
      `Série desde o início sem venda registrada até ${today}: esperado um intervalo de meses`,
    );
  }
  return firstSaleDate.slice(0, 7);
}

/**
 * Meses AAAA-MM da série: o intervalo pedido, "desde o início" (mês da primeira venda) ou os últimos 6; no
 * máximo 13, ficando com os mais recentes (`clamped`).
 *
 * @example requestedMonths({ deMes: '2026-10' }, '2026-12-20', null) // { months: ['2026-10', '2026-11', '2026-12'], clamped: false }
 */
export function requestedMonths(
  input: MonthsInput,
  today: string,
  firstSaleDate: string | null,
): RequestedMonths {
  const until = input.ateMes ?? today.slice(0, 7);
  monthRange(until, today);
  const from = firstMonthOf(input, until, today, firstSaleDate);
  if (from > until) {
    throw new ToolInputError(
      `Meses invertidos (deMes ${from}, ateMes ${until}): esperado deMes até ateMes`,
    );
  }
  const months = monthsBetween(from, until);
  const clamped = months.length > MAX_MONTHS;
  return { months: months.slice(-MAX_MONTHS), clamped };
}

/**
 * Meses que entram na média (risco 5): fora o atual, o da primeira venda (começou no meio) e os de antes dela.
 *
 * @example closedMonths(['2026-09', '2026-10', '2026-11', '2026-12'], '2026-12-20', '2026-09-12') // ['2026-10', '2026-11']
 */
export function closedMonths(
  months: readonly string[],
  today: string,
  firstSaleDate: string | null,
): string[] {
  if (firstSaleDate === null) return [];
  const current = today.slice(0, 7);
  return months.filter(
    (month) => month < current && `${month}-01` >= firstSaleDate,
  );
}

function sumOf(rows: readonly MonthTotal[]): { cents: number; orders: number } {
  return {
    cents: rows.reduce((sum, row) => sum + toCents(row.revenue), 0),
    orders: rows.reduce((sum, row) => sum + row.orders, 0),
  };
}

/**
 * Total exato da série (centavos) e média dos meses fechados, arredondada (pedidos em número inteiro).
 *
 * @example monthlyTotals(rows, ['2026-10', '2026-11']).closedMonthsAverage // { revenue: '2500.01', orders: 96 }
 */
export function monthlyTotals(
  rows: readonly MonthRow[],
  averagedMonths: readonly string[],
): { total: MonthTotal; closedMonthsAverage: MonthTotal | null } {
  const all = sumOf(rows);
  const total = { revenue: formatCents(all.cents), orders: all.orders };
  const closed = rows.filter((row) => averagedMonths.includes(row.month));
  if (closed.length === 0) return { total, closedMonthsAverage: null };
  const sum = sumOf(closed);
  const closedMonthsAverage = {
    revenue: formatCents(Math.round(sum.cents / closed.length)),
    orders: Math.round(sum.orders / closed.length),
  };
  return { total, closedMonthsAverage };
}
