import type { InvoiceItem } from '../api/invoice-types';
import { centsToMoney, formatAmount, moneyToCents } from '../api/money';
import type { Money } from '../api/types';

/**
 * Itens da nota fora da lanchonete (pedido do usuário, 2026-10-25): pão de forma, massa de
 * tomate e outras compras de casa no mesmo cupom. Saem do valor do gasto e de Compras → Preços.
 */

/** As marcas de uma nota: as posições de fora, o valor líquido em centavos e a divisão do desconto. */
export interface OutsideMarks {
  positions: number[];
  /** Valor líquido dos itens de fora (com desconto abatido, 2026-11-08). */
  cents: number;
  /** Valor cheio dos itens de fora, sem o desconto. */
  grossCents: number;
  /** Quanto do desconto ficou para a lanchonete (calculado dos descontos dos itens, 2026-12-19). */
  businessDiscount: Money;
  /** Descontos digitados dos itens (2026-12-19), só os maiores que zero. */
  itemDiscounts: ItemDiscount[];
}

export interface InvoiceSplitInput {
  amountDueCents: number;
  outsideGrossCents: number;
  discountCents: number;
  businessDiscountCents: number;
}

export interface InvoiceSplit {
  outsideNetCents: number;
  businessCents: number;
}

/**
 * Divide o valor da nota entre compras de fora e lanchonete atribuindo o desconto
 * (pedido do usuário, 2026-11-08): foraLíquido = foraCheio - (desconto - descontoDaLanchonete);
 * daLanchonete = aPagar - foraLíquido. Sempre em centavos inteiros.
 *
 * @example calculateInvoiceSplit({ amountDueCents: 4314, outsideGrossCents: 2856, discountCents: 719, businessDiscountCents: 0 })
 * // { outsideNetCents: 2137, businessCents: 2177 }
 */
export function calculateInvoiceSplit(input: InvoiceSplitInput): InvoiceSplit {
  const {
    amountDueCents,
    outsideGrossCents,
    discountCents,
    businessDiscountCents,
  } = input;
  if (outsideGrossCents === 0) {
    return { outsideNetCents: 0, businessCents: amountDueCents };
  }
  const outsideDiscount = discountCents - businessDiscountCents;
  const outsideNetCents = outsideGrossCents - outsideDiscount;
  const businessCents = amountDueCents - outsideNetCents;
  return { outsideNetCents, businessCents };
}

export interface OutsideMarksInput {
  items: InvoiceItem[];
  positions: number[];
  discount?: Money;
  businessDiscount?: Money;
  amountDue?: Money;
  itemDiscounts?: ItemDiscount[];
}

/**
 * Calcula as marcas e a divisão do valor da nota (pedido do usuário, 2026-11-08).
 *
 * @example outsideMarksOf({ items, positions: [9, 10] }) // { positions: [9, 10], cents: 978, grossCents: 978, businessDiscount: '0.00' }
 */
export function outsideMarksOf(input: OutsideMarksInput): OutsideMarks {
  const {
    items,
    positions,
    discount = '0.00',
    businessDiscount = discount,
    amountDue = '0.00',
    itemDiscounts = [],
  } = input;
  const grossCents = outsideGrossCentsOf(items, positions);
  const split = calculateInvoiceSplit({
    amountDueCents: moneyToCents(amountDue),
    outsideGrossCents: grossCents,
    discountCents: moneyToCents(discount),
    businessDiscountCents: moneyToCents(businessDiscount),
  });
  return {
    positions,
    cents: split.outsideNetCents,
    grossCents,
    businessDiscount,
    itemDiscounts,
  };
}

/** Valor cheio dos itens de fora, em centavos. */
function outsideGrossCentsOf(
  items: readonly InvoiceItem[],
  positions: readonly number[],
): number {
  const chosen = new Set(positions);
  return items
    .filter((item) => chosen.has(item.position))
    .reduce((sum, item) => sum + moneyToCents(item.total), 0);
}

/** As posições que a nota gravada marcou (a da prévia vem sem a marca: nenhuma). */
export function savedOutsidePositions(items: InvoiceItem[]): number[] {
  return items
    .filter((item) => item.outsideBusiness)
    .map((item) => item.position);
}

/**
 * Troca a marca de uma linha da tela, que pode juntar várias da nota (2026-10-30).
 *
 * @example toggledPositions([2, 9], [5, 6]) // [2, 5, 6, 9]
 */
export function toggledPositions(
  positions: number[],
  group: number[],
): number[] {
  if (group.every((position) => positions.includes(position)))
    return positions.filter((position) => !group.includes(position));
  return [...new Set([...positions, ...group])].sort((a, b) => a - b);
}

/**
 * O "a pagar" da nota menos os itens de fora líquidos (nunca abaixo de zero).
 *
 * @example businessAmountOf('447.26', 1467) // '432.59'
 */
export function businessAmountOf(
  amountDue: Money,
  outsideCents: number,
): Money {
  return centsToMoney(Math.max(0, moneyToCents(amountDue) - outsideCents));
}

/** @example outsideLabel(3) // '3 fora' */
export function outsideLabel(count: number): string {
  return `${count} fora`;
}

/** Os descontos de uma nota ao gravar as marcas: o da nota, o digitado e o já gravado. */
export interface OutsideDiscounts {
  invoice?: string;
  typed: string | null;
  initial?: string;
}

/**
 * O desconto da lanchonete só vai junto quando a nota tem desconto e há item de fora: vale o
 * digitado, senão o gravado, senão o da nota inteira.
 *
 * @example outsideDiscountToSend([3], { invoice: '2.00', typed: null }) // "2.00"
 */
export function outsideDiscountToSend(
  positions: number[],
  discounts: OutsideDiscounts,
): string | undefined {
  const hasDiscount = moneyToCents(discounts.invoice ?? '0.00') > 0;
  if (!hasDiscount || positions.length === 0) return undefined;
  return discounts.typed ?? discounts.initial ?? discounts.invoice;
}

/** Desconto digitado de um item da nota (2026-12-19), como o corpo `itemDiscounts` leva. */
export interface ItemDiscount {
  position: number;
  discount: Money;
}

/** Soma em centavos do campo `cents` das linhas escolhidas por `pick`. */
function sumCentsWhere<T>(
  lines: readonly T[],
  pick: (line: T) => boolean,
  cents: (line: T) => number,
): number {
  return lines.filter(pick).reduce((sum, line) => sum + cents(line), 0);
}

/** Desconto digitado de cada posição; quem não está na lista vale 0. */
const discountCentsByPosition = (discounts: readonly ItemDiscount[]) => {
  const byPosition = new Map(
    discounts.map((d) => [d.position, moneyToCents(d.discount)]),
  );
  return (position: number): number => byPosition.get(position) ?? 0;
};

/** O desconto da lanchonete e quanto dele os itens da lanchonete já explicam, em centavos. */
function businessDiscountParts(
  items: readonly InvoiceItem[],
  positions: readonly number[],
  discounts: readonly ItemDiscount[],
  noteDiscount: Money,
): { derivedCents: number; typedCents: number } {
  const outside = new Set(positions);
  const discountOf = discountCentsByPosition(discounts);
  const typedCents = sumCentsWhere(
    items,
    (item) => !outside.has(item.position),
    (item) => discountOf(item.position),
  );
  const outsideGrossCents = outsideGrossCentsOf(items, positions);
  const noteCents = moneyToCents(noteDiscount);
  const derivedCents = Math.min(
    noteCents,
    Math.max(typedCents, noteCents - outsideGrossCents),
  );
  return { derivedCents, typedCents };
}

/**
 * Desconto da lanchonete pelos descontos dos itens (espelho do backend, 2026-12-19):
 * `min(nota, max(Σ itens da lanchonete, nota − Σ cheio dos itens de fora))`. A sobra que ninguém
 * digitou vai para os itens de fora até o valor cheio deles; o resto fica na lanchonete.
 *
 * @example derivedBusinessDiscount(cupom, [3], [{ position: 1, discount: '2.40' }], '9.36') // '9.36'
 */
export function derivedBusinessDiscount(
  items: readonly InvoiceItem[],
  positions: readonly number[],
  discounts: readonly ItemDiscount[],
  noteDiscount: Money,
): Money {
  const { derivedCents } = businessDiscountParts(
    items,
    positions,
    discounts,
    noteDiscount,
  );
  return centsToMoney(derivedCents);
}

/**
 * Centavos do desconto da nota que ainda faltam digitar nos itens da lanchonete (o aviso "Faltam
 * R$ X para fechar o desconto da nota"); nunca negativo.
 *
 * @example missingDiscountCents(cupom, [], soTresDescontos, '9.36') // 240
 */
export function missingDiscountCents(
  items: readonly InvoiceItem[],
  positions: readonly number[],
  discounts: readonly ItemDiscount[],
  noteDiscount: Money,
): number {
  const { derivedCents, typedCents } = businessDiscountParts(
    items,
    positions,
    discounts,
    noteDiscount,
  );
  return Math.max(0, derivedCents - typedCents);
}

/**
 * Reparte o desconto digitado num grupo da tela entre as linhas da nota que ele junta: proporcional
 * ao total de cada linha, em centavos, o resto na última (2026-12-19).
 *
 * @example spreadGroupDiscount([{ position: 1, total: '10.00' }, { position: 2, total: '20.00' }], '1.00')
 * // [{ position: 1, discount: '0.33' }, { position: 2, discount: '0.67' }]
 */
export function spreadGroupDiscount(
  lines: readonly { position: number; total: Money }[],
  discount: Money,
): ItemDiscount[] {
  const discountCents = moneyToCents(discount);
  const totalCents = lines.reduce((sum, l) => sum + moneyToCents(l.total), 0);
  const shares = lines.map((line) =>
    totalCents === 0
      ? 0
      : Math.floor((discountCents * moneyToCents(line.total)) / totalCents),
  );
  const spread = shares.slice(0, -1).reduce((sum, cents) => sum + cents, 0);
  shares[shares.length - 1] = discountCents - spread;
  return lines.map((line, i) => ({
    position: line.position,
    discount: centsToMoney(shares[i]),
  }));
}

/**
 * Etiqueta do item com desconto: o valor e a fatia do total do item, 2 casas, meio sobe.
 *
 * @example discountTagText('2.16', '42.90') // 'desconto − 2,16 (5,03%)'
 */
export function discountTagText(discount: Money, total: Money): string {
  const discountCents = moneyToCents(discount);
  const totalCents = moneyToCents(total);
  const hundredths =
    totalCents === 0
      ? 0
      : Math.floor(
          (2 * discountCents * 10_000 + totalCents) / (2 * totalCents),
        );
  const percent = `${Math.floor(hundredths / 100)},${String(hundredths % 100).padStart(2, '0')}`;
  return `desconto \u2212 ${formatAmount(discount)} (${percent}%)`;
}

/**
 * Os descontos gravados nos itens da nota, só os maiores que zero (a prévia da SEFAZ vem sem).
 *
 * @example savedItemDiscounts(notaGravada.items) // [{ position: 2, discount: '2.16' }]
 */
export function savedItemDiscounts(
  items: readonly InvoiceItem[],
): ItemDiscount[] {
  return items
    .filter((item) => moneyToCents(item.discount ?? '0') > 0)
    .map((item) => ({
      position: item.position,
      discount: item.discount ?? '0',
    }));
}

/**
 * Os itens com o desconto da lista (posição fora dela vale 0), para a nota em edição mostrar o
 * riscado do que acabou de ser digitado.
 *
 * @example itemsWithDiscounts(items, [{ position: 3, discount: '1.00' }])[2].discount // '1.00'
 */
export function itemsWithDiscounts(
  items: readonly InvoiceItem[],
  discounts: readonly ItemDiscount[],
): InvoiceItem[] {
  const byPosition = new Map(discounts.map((d) => [d.position, d.discount]));
  return items.map((item) => ({
    ...item,
    discount: byPosition.get(item.position) ?? '0.00',
  }));
}

/** Itens, desconto e "a pagar" da nota, o que as marcas precisam. */
interface MarkedInvoice {
  items: InvoiceItem[];
  discount: Money;
  amountDue: Money;
}

/**
 * As marcas com o desconto da lanchonete calculado dos descontos dos itens (2026-12-19): o que a
 * caixinha "Fora" e o campo "Desconto R$" mandam a quem marca.
 *
 * @example marksWithItemDiscounts(invoice, [3], descontos).businessDiscount // '9.36'
 */
export function marksWithItemDiscounts(
  invoice: MarkedInvoice,
  positions: number[],
  itemDiscounts: ItemDiscount[],
): OutsideMarks {
  const { items, discount, amountDue } = invoice;
  return outsideMarksOf({
    items,
    positions,
    discount,
    amountDue,
    itemDiscounts,
    businessDiscount: derivedBusinessDiscount(
      items,
      positions,
      itemDiscounts,
      discount,
    ),
  });
}
