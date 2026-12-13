import { UnprocessableEntityException } from '@nestjs/common';
import { formatCents, toCents } from '../common/money.js';
import {
  assertOutsidePositions,
  calculateInvoiceSplit,
  outsideGrossCentsOf,
  resolveBusinessDiscount,
} from '../expenses/outside-items.js';
import type { OutsideItemsInput } from './purchase-input.js';
import type {
  OutsideItemsChange,
  OutsideSnapshot,
} from './purchase-records.js';

const centsOf = (items: OutsideSnapshot['items']): number =>
  items.reduce((sum, item) => sum + toCents(item.total), 0);

function netOutsideCents(
  gross: number,
  discount?: string,
  businessDiscount?: string,
): number {
  return calculateInvoiceSplit({
    amountDueCents: 0,
    outsideGrossCents: gross,
    discountCents: toCents(discount ?? '0.00'),
    businessDiscountCents: toCents(businessDiscount ?? discount ?? '0.00'),
  }).outsideNetCents;
}

/** Valor líquido dos itens de fora como está na nota e como ficaria com as posições escolhidas. */
function outsideNetBeforeAfter(
  snapshot: OutsideSnapshot,
  positions: number[],
  businessDiscount?: string,
): { before: number; after: number } {
  const chosen = new Set(positions);
  const beforeGross = centsOf(snapshot.items.filter((i) => i.outsideBusiness));
  const afterGross = centsOf(
    snapshot.items.filter((i) => chosen.has(i.position)),
  );
  return {
    before: netOutsideCents(
      beforeGross,
      snapshot.discount,
      snapshot.businessDiscount,
    ),
    after: netOutsideCents(
      afterGross,
      snapshot.discount,
      businessDiscount ?? snapshot.discount,
    ),
  };
}

/**
 * Valor do gasto depois de trocar os itens de fora em Compras (2026-10-25): pela diferença, para
 * não perder um ajuste feito à mão no Caixa. Marcar desconta o valor líquido; desmarcar devolve.
 * Gasto zerado ou negativo é 422 (o admin ajusta o valor no Caixa antes).
 *
 * @example rebalancedExpenseAmount({ expenseAmount: '447.26', items, … }, [9]) // '442.37'
 */
export function rebalancedExpenseAmount(
  snapshot: OutsideSnapshot,
  positions: number[],
  businessDiscount?: string,
): string {
  const { before, after } = outsideNetBeforeAfter(
    snapshot,
    positions,
    businessDiscount,
  );
  const cents = toCents(snapshot.expenseAmount) + before - after;
  if (cents > 0) return formatCents(cents);
  throw new UnprocessableEntityException(
    `O gasto #${snapshot.expenseId} ficaria com R$ ${formatCents(cents)} (lançado R$ ${snapshot.expenseAmount}, itens de fora R$ ${formatCents(after)}): esperado valor maior que zero; ajuste o gasto no Caixa antes`,
  );
}

/** Desconto da lanchonete a gravar com as posições pedidas (ver resolveBusinessDiscount). */
function businessDiscountFor(
  snapshot: OutsideSnapshot,
  input: OutsideItemsInput,
): string {
  const outsideGrossCents = outsideGrossCentsOf(
    snapshot.items,
    input.positions,
  );
  return resolveBusinessDiscount(
    input.positions,
    input.businessDiscount,
    snapshot.discount,
    outsideGrossCents,
  );
}

/**
 * Troca dos itens de fora pedida pelo admin, já com o desconto da lanchonete resolvido e o valor
 * novo do gasto (422 se as posições não existem ou se o gasto ficaria zerado).
 *
 * @example planOutsideItemsChange(12, snapshot, { positions: [9] }) // { expenseAmount: '442.37', … }
 */
export function planOutsideItemsChange(
  invoiceId: number,
  snapshot: OutsideSnapshot,
  input: OutsideItemsInput,
): OutsideItemsChange {
  assertOutsidePositions(input.positions, snapshot.items.length);
  const businessDiscount = businessDiscountFor(snapshot, input);
  return {
    invoiceId,
    expenseId: snapshot.expenseId,
    positions: input.positions,
    businessDiscount,
    previousAmount: snapshot.expenseAmount,
    expenseAmount: rebalancedExpenseAmount(
      snapshot,
      input.positions,
      businessDiscount,
    ),
  };
}
