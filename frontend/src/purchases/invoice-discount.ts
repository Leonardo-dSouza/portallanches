import type { InvoiceView } from '../api/invoice-types';
import {
  centsToMoney,
  formatMoney,
  moneyToCents,
  toApiMoney,
} from '../api/money';
import type { Money } from '../api/types';
import { outsideMarksOf, type OutsideMarks } from './outside-items';

function outsideGrossCentsOf(
  items: InvoiceView['items'],
  positions: number[],
): number {
  const chosen = new Set(positions);
  return items
    .filter((item) => chosen.has(item.position))
    .reduce((sum, item) => sum + moneyToCents(item.total), 0);
}

/** O resultado de conferir o desconto digitado: o valor da API ou o aviso. */
export type DiscountCheck =
  { problem: null; parsed: Money } | { problem: string; parsed: null };

/**
 * O desconto da lanchonete vai de (desconto − itens de fora), nunca abaixo de zero, até o desconto
 * da nota inteira.
 *
 * @example checkBusinessDiscount('1,50', invoice, [3]) // { problem: null, parsed: '1.50' }
 */
export function checkBusinessDiscount(
  typed: string,
  invoice: InvoiceView,
  positions: number[],
): DiscountCheck {
  const parsed = toApiMoney(typed);
  if (parsed === null)
    return { problem: 'Valor inválido para o desconto', parsed: null };
  const maxCents = moneyToCents(invoice.discount);
  const outsideCents = outsideGrossCentsOf(invoice.items, positions);
  const minCents = Math.max(0, maxCents - outsideCents);
  const cents = moneyToCents(parsed);
  if (cents >= minCents && cents <= maxCents) return { problem: null, parsed };
  const minText = formatMoney(centsToMoney(minCents));
  const maxText = formatMoney(invoice.discount);
  const problem = `O desconto deve ficar entre ${minText} e ${maxText}`;
  return { problem, parsed: null };
}

/**
 * O desconto da lanchonete que vale para as marcas: sem item de fora, o da nota inteira; com
 * item, o marcado agora, senão o gravado, senão o da nota.
 *
 * @example shownBusinessDiscount(invoice, [3], null) // invoice.businessDiscount ?? invoice.discount
 */
export function shownBusinessDiscount(
  invoice: InvoiceView,
  positions: number[],
  marked: string | null | undefined,
): Money {
  if (positions.length === 0) return invoice.discount;
  return marked ?? invoice.businessDiscount ?? invoice.discount;
}

/**
 * O campo volta a este valor quando as marcas mudam: sem item de fora, o desconto da nota; com
 * item, o marcado agora, senão o da nota (o gravado não volta).
 *
 * @example resetBusinessDiscount(invoice, [], '1.00') // invoice.discount
 */
export function resetBusinessDiscount(
  invoice: InvoiceView,
  positions: number[],
  marked: string | null | undefined,
): Money {
  if (positions.length === 0) return invoice.discount;
  return marked ?? invoice.discount;
}

/**
 * As marcas da nota com o desconto da lanchonete dado.
 *
 * @example marksWithDiscount(invoice, [3], '1.50').businessDiscount // "1.50"
 */
export function marksWithDiscount(
  invoice: InvoiceView,
  positions: number[],
  businessDiscount: Money,
): OutsideMarks {
  const { items, discount, amountDue } = invoice;
  return outsideMarksOf({
    items,
    positions,
    discount,
    businessDiscount,
    amountDue,
  });
}
