import { formatCents } from '../common/money.js';
import type { LastPaidPrice } from '../purchases/purchases.api.js';
import type { SaleProduct } from './order-pricing.js';

/** O preço de custo de um produto revendido: o último valor pago e o dia da compra. */
export interface ProductCost {
  productId: number;
  unitCost: string;
  purchasedAt: string;
}

/**
 * O insumo de quem é só revendido (a Heineken, a lata): receita de um insumo só. Lanche e combo
 * misturam compras de datas diferentes, então ficam sem preço de custo pronto.
 *
 * @example resoldSupplyOf(heineken)?.supplyId // 20
 */
export function resoldSupplyOf(
  product: Pick<SaleProduct, 'isBundle' | 'components'>,
): SaleProduct['components'][number] | null {
  if (product.isBundle || product.components.length !== 1) return null;
  return product.components[0];
}

/**
 * O preço de custo de cada produto revendido com compra registrada, arredondado ao centavo.
 *
 * @example productCosts([heineken], lastPaid) // [{ productId: 61, unitCost: '5.49', purchasedAt: '2026-12-18T…' }]
 */
export function productCosts(
  products: SaleProduct[],
  lastPaid: Map<number, LastPaidPrice>,
): ProductCost[] {
  return products.flatMap((product) => {
    const component = resoldSupplyOf(product);
    const paid = component && lastPaid.get(component.supplyId);
    if (!paid) return [];
    const cents = Math.round(
      Number(paid.paidPerUnit) * Number(component.quantity) * 100,
    );
    if (cents <= 0) return [];
    const unitCost = formatCents(cents);
    return [{ productId: product.id, unitCost, purchasedAt: paid.purchasedAt }];
  });
}
