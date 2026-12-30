import { assertAddonsAllowed } from './order-addons.js';
import { assertRequiredChoices } from './order-choices.js';
import { productIdsOf, type OrderItemInput } from './order-item-input.js';
import type { DiscountRequest } from './order-discount.js';
import { flattenEntries } from './order-item-tree.js';
import { priceOrderEntries, type OrderEntry } from './order-pricing.js';
import type { OrderCatalog } from './orders.api.js';
import { sortItemsByCategory } from './item-order.js';
import { assertRemovalsAllowed } from './order-removals.js';
import { saleNeeds, type SaleNeed } from './stock-needs.js';
import { withPriceList, type PriceList } from './price-list.js';

/** Linhas com preço e CMV da época e o que elas tiram do estoque. */
export interface PricedItems {
  items: OrderEntry[];
  /** O desconto pedido para cada linha, na ordem de `items` (elas saem por categoria). */
  discounts: DiscountRequest[];
  /** A posição de cada linha no pedido salvo, na mesma ordem; ausente = não veio. */
  savedLines: (number | undefined)[];
  needs: SaleNeed[];
}

/**
 * Linhas com o preço do dia e o que elas tiram do estoque (pela composição de hoje). Usado pelo
 * pedido e pelo consumo interno; `previous` = linhas em edição, que mantêm o preço gravado.
 *
 * @example await priceItemsForDay(catalog, [{ productId: 9, quantity: 1, note: null, choiceProductId: null, addons: [], removedSupplyIds: [] }], '2026-09-22', [])
 */
export async function priceItemsForDay(
  catalog: Pick<OrderCatalog, 'findProductsForSale'>,
  input: OrderItemInput[],
  businessDate: string,
  previous: OrderEntry[],
  priceList: PriceList = 'STORE',
): Promise<PricedItems> {
  const ids = productIdsOf(input);
  const products = (await catalog.findProductsForSale(ids, businessDate)).map(
    (product) => withPriceList(product, priceList),
  );
  const byId = new Map(products.map((p) => [p.id, p]));
  assertAddonsAllowed(input, byId, previous);
  assertRequiredChoices(input, byId, previous);
  assertRemovalsAllowed(input, byId, previous);
  const sorted = sortItemsByCategory(input, byId);
  const items = priceOrderEntries(sorted, byId, previous);
  return {
    items,
    discounts: sorted.map((line) => line.discount),
    savedLines: sorted.map((line) => line.savedLine),
    needs: saleNeeds(flattenEntries(items), byId),
  };
}
