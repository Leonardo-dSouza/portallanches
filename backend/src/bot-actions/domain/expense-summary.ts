import {
  brl,
  dayMonth,
  formatQuantity,
} from '../../assistant/domain/card-format.js';
import { fromMilli, toMilli } from '../../common/quantity.js';
import { toCents } from '../../common/money.js';
import type { ExpenseDetails } from './expense-draft.js';
import { brlCents, fullCents, paidCents } from './expense-money.js';
import { itemText } from './expense-text.js';

/** Uma entrada no estoque: o saldo no sistema antes, e quanto entra. */
export interface StockEntry {
  before: string;
  entering: string;
  countUnit: string;
}

export interface SummaryContext {
  typeName: string;
  night: { closed: boolean; total: string };
  /** A noite do sistema agora e o dia do calendário: até as 6h podem ser diferentes. */
  currentNight: string;
  calendarDay: string;
  /** Por linha; nulo na que não mexe no estoque. */
  stock: (StockEntry | null)[];
  /** O pago antes da correção; nulo no primeiro resumo. */
  paidBefore: number | null;
}

/**
 * Como a noite aparece no resumo.
 *
 * @example nightLabel('2026-12-30', '2026-12-30', '2026-12-31') // '30/12 (em andamento)'
 */
export function nightLabel(
  businessDate: string,
  currentNight: string,
  calendarDay: string,
): string {
  const sameYear = businessDate.slice(0, 4) === calendarDay.slice(0, 4);
  const day = sameYear
    ? dayMonth(businessDate)
    : `${dayMonth(businessDate)}/${businessDate.slice(0, 4)}`;
  if (businessDate !== currentNight) return day;
  return businessDate === calendarDay
    ? `hoje (${day})`
    : `${day} (em andamento)`;
}

function moneyLines(
  details: ExpenseDetails,
  paidBefore: number | null,
): string[] {
  const paid = paidCents(details);
  const was =
    paidBefore !== null && paidBefore !== paid
      ? ` (era ${brlCents(paidBefore)})`
      : '';
  const { discount } = details;
  if (discount === null)
    return [`Pago: ${brlCents(paid)}${was || ' (sem desconto)'}`];
  const full = brlCents(fullCents(details));
  return [
    `Valor ${full} · desconto ${brl(discount)}`,
    `Pago: ${brlCents(paid)}${was}`,
  ];
}

/**
 * @example stockChange({ before: '10', entering: '24', countUnit: 'un' }) // '10 → 34 un (+24)'
 */
export function stockChange({
  before,
  entering,
  countUnit,
}: StockEntry): string {
  const after = fromMilli(toMilli(before) + toMilli(entering));
  const [from, to, plus] = [before, after, entering].map(formatQuantity);
  return `${from} → ${to} ${countUnit} (+${plus})`;
}

const stockLines = (stock: SummaryContext['stock']): string[] => {
  const [entry] = stock;
  return [entry ? `Estoque: ${stockChange(entry)}` : 'Não mexe no estoque'];
};

function titleOf(isPurchase: boolean, paidBefore: number | null): string {
  if (paidBefore !== null) return 'Corrigido, ainda não gravado';
  return isPurchase
    ? 'Nova compra, ainda não gravada'
    : 'Novo gasto, ainda não gravado';
}

/**
 * O resumo que a pessoa confere antes de confirmar.
 *
 * @example summaryText(details, context) // 'Novo gasto, ainda não gravado\nGelo · Mercado Exemplo\n…'
 */
export function summaryText(
  details: ExpenseDetails,
  context: SummaryContext,
): string {
  const { night, stock, paidBefore } = context;
  const { businessDate, place } = details;
  const total = toCents(night.total);
  const label = nightLabel(
    businessDate,
    context.currentNight,
    context.calendarDay,
  );
  const closed = night.closed
    ? ', já fechada. O resultado dessa noite vai mudar.'
    : '';
  return [
    titleOf(stock.some(Boolean), paidBefore),
    [itemText(details), place].filter(Boolean).join(' · '),
    ...moneyLines(details, paidBefore),
    `Tipo: ${context.typeName} · Noite: ${label}${closed}`,
    `Gastos da noite: ${brl(night.total)} → ${brlCents(total + paidCents(details))}`,
    ...stockLines(stock),
  ].join('\n');
}

/**
 * @example savedText(153, details, []) // 'Gasto #153 gravado: Conserto da chapa, R$ 160,00.'
 */
export function savedText(
  id: number,
  details: ExpenseDetails,
  stock: SummaryContext['stock'],
): string {
  const paid = brlCents(paidCents(details));
  const [entry] = stock;
  if (!entry) return `Gasto #${id} gravado: ${itemText(details)}, ${paid}.`;
  const entered = `+${formatQuantity(entry.entering)} ${entry.countUnit}`;
  return `Gasto #${id} gravado: ${paid}. Estoque: ${itemText(details)}, ${entered}.`;
}
