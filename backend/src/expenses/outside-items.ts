import {
  BadRequestException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { formatCents, toCents } from '../common/money.js';
import { describeReceived } from '../common/received-value.js';

/**
 * Itens da nota fora da lanchonete (pedido do usuário, 2026-10-25): pão de forma, massa de tomate
 * e outras compras de casa no mesmo cupom. Saem do valor do gasto e de Compras → Preços.
 */

/** A decisão gravada de um item: o código do produto no mercado e se ficou de fora. */
export interface OutsideDecision {
  code: string;
  outsideBusiness: boolean;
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

/**
 * Confere as posições marcadas contra a nota (itens 1 a N, como a SEFAZ numera). A nota inteira
 * de fora não é gasto da lanchonete: o caixa tira a nota ou desmarca um item.
 *
 * @example assertOutsidePositions([2], 3) // ok
 */
export function assertOutsidePositions(
  positions: number[],
  itemCount: number,
): void {
  const unknown = positions.find((p) => p > itemCount);
  if (unknown !== undefined)
    throw new BadRequestException(
      `Item ${unknown} não existe na nota (itens 1 a ${itemCount})`,
    );
  if (positions.length > 0 && positions.length >= itemCount)
    throw new UnprocessableEntityException(
      `A nota inteira está fora da lanchonete (${positions.length} de ${itemCount} itens): tire a nota do gasto ou desmarque um item`,
    );
}

/**
 * Soma o valor cheio dos itens de fora em centavos inteiros (2026-11-08).
 *
 * @example outsideGrossCentsOf([{ position: 1, total: '5.00' }], [1]) // 500
 */
export function outsideGrossCentsOf(
  items: { position: number; total: string }[],
  positions: number[],
): number {
  const chosen = new Set(positions);
  return items
    .filter((item) => chosen.has(item.position))
    .reduce((sum, item) => sum + toCents(item.total), 0);
}

/** Desconto de um item da nota, digitado olhando o cupom impresso (2026-12-19). */
export interface ItemDiscount {
  position: number;
  discount: string;
}

export interface DiscountedInvoiceItem {
  position: number;
  total: string;
  discount: string;
}

const NO_DISCOUNT = '0.00';

function assertKnownDiscountPositions(
  items: { position: number }[],
  discounts: ItemDiscount[],
): void {
  const known = new Set(items.map((item) => item.position));
  const unknown = discounts.find((d) => !known.has(d.position));
  if (unknown === undefined) return;
  throw new BadRequestException(
    `Item ${unknown.position} não existe na nota (itens 1 a ${items.length})`,
  );
}

/**
 * Junta os descontos pedidos aos itens: a lista troca todos (posição fora dela vale 0,00);
 * sem lista, fica o desconto gravado de cada item.
 *
 * @example withItemDiscounts([{ position: 1, total: '5.00' }], [{ position: 1, discount: '1.00' }])
 * // [{ position: 1, total: '5.00', discount: '1.00' }]
 */
export function withItemDiscounts(
  items: { position: number; total: string; discount?: string }[],
  discounts: ItemDiscount[] | undefined,
): DiscountedInvoiceItem[] {
  if (discounts === undefined) {
    return items.map(({ position, total, discount }) => ({
      position,
      total,
      discount: discount ?? NO_DISCOUNT,
    }));
  }
  assertKnownDiscountPositions(items, discounts);
  const byPosition = new Map(discounts.map((d) => [d.position, d.discount]));
  return items.map(({ position, total }) => ({
    position,
    total,
    discount: byPosition.get(position) ?? NO_DISCOUNT,
  }));
}

function discountCentsOf(items: DiscountedInvoiceItem[]): number {
  return items.reduce((sum, item) => sum + toCents(item.discount), 0);
}

/**
 * Desconto de item vai até o total do item, e a soma até o desconto da nota (400 com o recebido).
 *
 * @example assertItemDiscounts([{ position: 1, total: '5.00', discount: '1.00' }], '1.00') // ok
 */
export function assertItemDiscounts(
  items: DiscountedInvoiceItem[],
  noteDiscount: string,
): void {
  const tooBig = items.find((i) => toCents(i.discount) > toCents(i.total));
  if (tooBig !== undefined)
    throw new BadRequestException(
      `Desconto do item ${tooBig.position} maior que o total: recebido ${tooBig.discount}, esperado até ${tooBig.total}`,
    );
  const sumCents = discountCentsOf(items);
  if (sumCents <= toCents(noteDiscount)) return;
  throw new BadRequestException(
    `Soma dos descontos dos itens maior que o desconto da nota: recebido ${formatCents(sumCents)}, esperado até ${noteDiscount}`,
  );
}

/**
 * Desconto da lanchonete (decisão do dono, 2026-12-19): o desconto não digitado é de item de fora.
 * É a soma dos descontos dos itens da lanchonete, ou o que os itens de fora não comportam (o valor
 * cheio deles), o maior dos dois, limitado ao desconto da nota.
 *
 * @example derivedBusinessDiscount([{ position: 1, total: '5.00', discount: '1.00' }, { position: 2, total: '9.00', discount: '0.00' }], [2], '3.00') // '1.00'
 */
export function derivedBusinessDiscount(
  items: DiscountedInvoiceItem[],
  outsidePositions: number[],
  noteDiscount: string,
): string {
  const outside = new Set(outsidePositions);
  const businessItems = items.filter((item) => !outside.has(item.position));
  const noteCents = toCents(noteDiscount);
  const unabsorbedCents =
    noteCents - outsideGrossCentsOf(items, outsidePositions);
  const businessCents = Math.max(
    discountCentsOf(businessItems),
    unabsorbedCents,
  );
  return formatCents(Math.min(noteCents, businessCents));
}

/**
 * Confere as posições de fora e os descontos dos itens contra a nota e devolve o desconto da
 * lanchonete a gravar: o mesmo passo ao prender a nota no gasto e ao trocar marcas em Compras.
 *
 * @example checkedBusinessDiscount([{ position: 1, total: '5.00', discount: '1.00' }, { position: 2, total: '9.00', discount: '0.00' }], [2], '3.00') // '1.00'
 */
export function checkedBusinessDiscount(
  items: DiscountedInvoiceItem[],
  positions: number[],
  noteDiscount: string,
): string {
  assertOutsidePositions(positions, items.length);
  assertItemDiscounts(items, noteDiscount);
  return derivedBusinessDiscount(items, positions, noteDiscount);
}

/**
 * Posições dos itens já marcados como fora da lanchonete.
 *
 * @example outsidePositionsOf([{ position: 1, outsideBusiness: false }, { position: 2, outsideBusiness: true }]) // [2]
 */
export function outsidePositionsOf(
  items: readonly { position: number; outsideBusiness: boolean }[],
): number[] {
  return items.filter((i) => i.outsideBusiness).map((i) => i.position);
}

/**
 * Marca de item sem nota no gasto (nenhuma lida, ou a nota sendo tirada) é erro do pedido.
 *
 * @example assertNoInvoiceMarks([]) // ok
 */
export function assertNoInvoiceMarks(positions: number[] | undefined): void {
  if (!positions?.length) return;
  throw new BadRequestException(
    `Campo "outsidePositions" sem nota: recebido ${describeReceived(positions)}, esperado nenhum item marcado num gasto sem nota fiscal`,
  );
}

/**
 * Códigos que a nota mais recente marcou como de fora ("lembrar" por mercado + código): a
 * lista vem da decisão mais nova para a mais antiga, e só a primeira de cada código vale.
 *
 * @example latestOutsideCodes([{ code: 'pao', outsideBusiness: true }]) // Set { 'pao' }
 */
export function latestOutsideCodes(decisions: OutsideDecision[]): Set<string> {
  const seen = new Set<string>();
  const outside = new Set<string>();
  for (const { code, outsideBusiness } of decisions) {
    if (seen.has(code)) continue;
    seen.add(code);
    if (outsideBusiness) outside.add(code);
  }
  return outside;
}

/**
 * As linhas da nota nova com código lembrado como de fora (todas as linhas do mesmo produto).
 *
 * @example suggestedOutsidePositions([{ position: 2, code: 'pao' }], new Set(['pao'])) // [2]
 */
export function suggestedOutsidePositions(
  items: { position: number; code: string }[],
  outsideCodes: Set<string>,
): number[] {
  return items
    .filter((item) => outsideCodes.has(item.code))
    .map((item) => item.position);
}
