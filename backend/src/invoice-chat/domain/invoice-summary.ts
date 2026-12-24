import {
  brl,
  dayMonth,
  formatQuantity,
} from '../../assistant/domain/card-format.js';
import { toBusinessDate } from '../../closing/business-date.js';
import { formatCents, toCents } from '../../common/money.js';
import type { InvoiceEntrySummary } from '../../expenses/expenses.api.js';
import type { NfceInvoice, NfceItem } from '../../nfce/nfce-invoice.js';
import {
  stockPositionsOf,
  type DraftChoices,
  type InvoiceDraft,
} from './draft-choices.js';

/** Nome do tipo escolhido (nulo: falta escolher) e a noite de hoje, para dizer "hoje". */
export interface SummaryContext {
  typeName: string | null;
  today: string;
}

/** Valor sem o "R$", como nas linhas dos itens. */
const plainMoney = (money: string): string => brl(money).replace(/^R\$\s/, '');

/**
 * Resumo da nota para conferir antes de gravar (modelo aprovado em 2026-12-23), um dado por linha para
 * poder ser cortado em várias mensagens.
 *
 * @example summaryText(draft, summary, { typeName: 'Mercadoria', today: '2026-12-23' })
 */
export function summaryText(
  draft: Pick<InvoiceDraft, 'invoice' | 'choices'>,
  summary: InvoiceEntrySummary,
  context: SummaryContext,
): string {
  const { invoice, choices } = draft;
  const { items } = invoice;
  return [
    titleLine(invoice, summary),
    '',
    ...items.map((item) => itemLine(item, choices)),
    '',
    choicesLine(choices, context),
    ...itemsLine('Fora da lanchonete', items, choices.outsidePositions),
    stockLine(choices, summary),
    ...itemsLine(
      'Sem ligação, não entra no estoque',
      items,
      summary.unlinkedPositions,
    ),
    ...looseDiscountLine(invoice.discount, choices),
    'Para corrigir, escreva ajuda.',
  ].join('\n');
}

function titleLine(
  { items, issuedAt }: NfceInvoice,
  { vendorName, businessAmount }: InvoiceEntrySummary,
): string {
  const count = items.length === 1 ? '1 item' : `${items.length} itens`;
  const issued = dayMonth(toBusinessDate(issuedAt));
  return [vendorName, issued, count, brl(businessAmount)].join(' · ');
}

function choicesLine(
  { businessDate }: DraftChoices,
  { typeName, today }: SummaryContext,
): string {
  const type = typeName ? `Tipo: ${typeName}` : 'Escolha o tipo: escreva tipo';
  return `${type} · Noite: ${nightLabel(businessDate, today)}`;
}

function itemLine(item: NfceItem, { itemDiscounts }: DraftChoices): string {
  const { position, description, quantity, unit, total } = item;
  const own = itemDiscounts.find((d) => d.position === position);
  const discount = own ? ` (desconto ${plainMoney(own.discount)})` : '';
  return `${position}. ${description} ${formatQuantity(quantity)} ${unit} · ${plainMoney(total)}${discount}`;
}

const nightLabel = (businessDate: string, today: string): string =>
  businessDate === today
    ? `hoje (${dayMonth(businessDate)})`
    : dayMonth(businessDate);

/** Nenhuma linha quando não há item. */
function itemsLine(
  label: string,
  items: readonly NfceItem[],
  positions: readonly number[],
): string[] {
  const named = items
    .filter(({ position }) => positions.includes(position))
    .map(({ position, description }) => `${position}. ${description}`);
  return named.length > 0 ? [`${label}: ${named.join(', ')}`] : [];
}

function stockLine(
  choices: DraftChoices,
  { stockCandidates }: InvoiceEntrySummary,
): string {
  const entering = stockPositionsOf(choices, stockCandidates);
  const named = stockCandidates
    .filter(({ position }) => entering.includes(position))
    .map(({ position, supplyName }) => `${position}. ${supplyName}`);
  return `Estoque: ${named.join(', ') || 'nenhum item'}`;
}

/** Desconto da nota que ninguém disse de qual item é. */
function looseDiscountLine(
  noteDiscount: string,
  { itemDiscounts }: DraftChoices,
): string[] {
  const placed = itemDiscounts.reduce((sum, d) => sum + toCents(d.discount), 0);
  const loose = toCents(noteDiscount) - placed;
  return loose > 0 ? [`⚠ Desconto de ${brl(formatCents(loose))} sem item`] : [];
}
