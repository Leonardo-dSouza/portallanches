import {
  brl,
  dayMonth,
  formatQuantity,
} from '../../assistant/domain/card-format.js';
import { fromMilli, toMilli } from '../../common/quantity.js';
import { toCents } from '../../common/money.js';
import type { DraftLine, ExpenseDetails } from './expense-draft.js';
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
export function stockChange(
  { before, entering, countUnit }: StockEntry,
  withPlus = true,
): string {
  const after = fromMilli(toMilli(before) + toMilli(entering));
  const [from, to, plus] = [before, after, entering].map(formatQuantity);
  const change = `${from} → ${to} ${countUnit}`;
  return withPlus ? `${change} (+${plus})` : change;
}

function itemLine(
  { supply, typed, amount }: DraftLine,
  entry: StockEntry | null,
  index: number,
): string {
  const name = `${index + 1}. ${supply?.name ?? typed}`;
  const priced = amount === null ? name : `${name}: ${brl(amount)}`;
  const effect = entry ? `estoque ${stockChange(entry, false)}` : 'só o gasto';
  return `${priced} · ${effect}`;
}

/** Vários itens: um por linha, com o que cada um faz no estoque. */
function manyLines(
  { lines, place }: ExpenseDetails,
  stock: SummaryContext['stock'],
): string[] {
  const items = lines.map((line, index) => itemLine(line, stock[index], index));
  return place ? [place, ...items] : items;
}

/** Só com o total, o valor de cada linha é estimado pelo último preço, como na tela, que marca "a conferir". */
function reviewLines({ lines }: ExpenseDetails): string[] {
  const supplies = lines.filter(({ supply }) => supply !== null);
  if (lines.length === 1 || supplies.length === 0) return [];
  if (supplies.some(({ amount }) => amount === null))
    return ['O valor de cada item é estimado. Confira depois no sistema.'];
  return supplies.length < lines.length
    ? ['No sistema fica "a conferir", porque um item não é do estoque.']
    : [];
}

const stockLines = (stock: SummaryContext['stock']): string[] => {
  const [entry] = stock;
  return [entry ? `Estoque: ${stockChange(entry)}` : 'Não mexe no estoque'];
};

function titleOf(isPurchase: boolean, paidBefore: number | null): string {
  if (paidBefore !== null) return 'Corrigi. Confira de novo:';
  return isPurchase ? 'Confira a compra:' : 'Confira o gasto:';
}

/**
 * O resumo que a pessoa confere antes de confirmar.
 *
 * @example summaryText(details, context) // 'Confira o gasto:\nGelo · Mercado Exemplo\n…\n\nPosso gravar?'
 */
export function summaryText(
  details: ExpenseDetails,
  context: SummaryContext,
): string {
  const { stock, paidBefore } = context;
  const isMany = details.lines.length > 1;
  const single = [itemText(details), details.place].filter(Boolean).join(' · ');
  return [
    titleOf(stock.some(Boolean), paidBefore),
    ...(isMany ? manyLines(details, stock) : [single]),
    ...moneyLines(details, paidBefore),
    ...reviewLines(details),
    ...nightLines(details, context),
    ...(isMany ? [] : stockLines(stock)),
    '',
    stock.some(Boolean)
      ? 'Posso gravar e adicionar no estoque?'
      : 'Posso gravar?',
  ].join('\n');
}

function nightLines(
  details: ExpenseDetails,
  { night, typeName, currentNight, calendarDay }: SummaryContext,
): string[] {
  const label = nightLabel(details.businessDate, currentNight, calendarDay);
  const closed = night.closed
    ? ', já fechada. O resultado dessa noite vai mudar.'
    : '';
  const after = brlCents(toCents(night.total) + paidCents(details));
  return [
    `Tipo: ${typeName} · Noite: ${label}${closed}`,
    `Gastos da noite: ${brl(night.total)} → ${after}`,
  ];
}

/**
 * @example savedText(153, details, []) // 'Pronto! Gasto #153 gravado: Conserto da chapa, R$ 160,00.'
 */
export function savedText(
  id: number,
  details: ExpenseDetails,
  stock: SummaryContext['stock'],
): string {
  const paid = brlCents(paidCents(details));
  const { length } = details.lines;
  if (length > 1) {
    const ending = stock.some(Boolean) ? ' Estoque atualizado.' : '';
    return `Pronto! Gasto #${id} gravado: ${length} itens, ${paid}.${ending}`;
  }
  const [entry] = stock;
  if (!entry)
    return `Pronto! Gasto #${id} gravado: ${itemText(details)}, ${paid}.`;
  const entered = `+${formatQuantity(entry.entering)} ${entry.countUnit}`;
  return `Pronto! Gasto #${id} gravado: ${paid}. Estoque: ${itemText(details)}, ${entered}.`;
}
