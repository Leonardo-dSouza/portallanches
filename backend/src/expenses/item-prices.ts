import { formatCents, toCents } from '../common/money.js';
import { toMilli } from '../common/quantity.js';

const PRICE_SCALE = 4;
// quantity tem 3 casas (milli = 10^3) e unitPrice tem 4 casas (10^4) → produto em 10^-7;
// centavos são 10^-2, então dividimos por 10^5 = 100_000n.
const PRODUCT_TO_CENTS = 100_000n;

/** Item de gasto com quantidade convertida e valor opcional dado pelo admin. */
export interface PricedItemInput {
  supplyId: number;
  quantity: string;
  amount: string | null;
}

function toScaledPrice(decimal: string): bigint {
  const [integerPart, decimals = ''] = decimal.split('.');
  const padded = decimals.slice(0, PRICE_SCALE).padEnd(PRICE_SCALE, '0');
  return BigInt(`${integerPart}${padded}`);
}

function lineCentsFromUnit(quantity: string, unitPrice: string): number {
  const product = BigInt(toMilli(quantity)) * toScaledPrice(unitPrice);
  const cents = (2n * product + PRODUCT_TO_CENTS) / (2n * PRODUCT_TO_CENTS);
  return Number(cents);
}

/**
 * Preenche o valor das linhas sem preço dado pelo admin: 1 item leva o total do gasto;
 * vários itens usam `quantidade × último preço conhecido` (ou `null` sem preço conhecido).
 *
 * @example fillItemAmounts([{ supplyId: 10, quantity: '48', amount: null }], 6960, new Map([[10, '1.45']])) // ['69.60']
 */
export function fillItemAmounts(
  items: PricedItemInput[],
  totalCents: number,
  lastUnitPrice: ReadonlyMap<number, string>,
): (string | null)[] {
  if (items.length === 0) return [];
  if (items.length === 1) {
    const [only] = items;
    return [only.amount ?? formatCents(totalCents)];
  }
  return items.map((item) => {
    if (item.amount !== null) return item.amount;
    const unitPrice = lastUnitPrice.get(item.supplyId);
    if (unitPrice === undefined) return null;
    return formatCents(lineCentsFromUnit(item.quantity, unitPrice));
  });
}

/**
 * Verdadeiro quando algum item ficou sem preço ou a soma das linhas não bate com o gasto
 * ("Preço a conferir" para o admin). Sem itens, sempre falso.
 *
 * @example priceReviewOf(['69.60', '57.60'], 13000) // true
 */
export function priceReviewOf(
  amounts: readonly (string | null)[],
  totalCents: number,
): boolean {
  if (amounts.length === 0) return false;
  let sumCents = 0;
  for (const amount of amounts) {
    if (amount === null) return true;
    sumCents += toCents(amount);
  }
  return sumCents !== totalCents;
}
