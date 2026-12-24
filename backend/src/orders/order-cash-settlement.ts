import type { OrderRecord } from './order-repository.js';
import { isSplitPayment } from './payment-parts.js';

/** O que a regra do acerto olha no pedido. */
type CashDebt = Pick<
  OrderRecord,
  'type' | 'prepaid' | 'paymentMethodId' | 'paymentParts'
>;

/**
 * As formas usadas no pedido: as das partes no dividido, a única nos outros, nenhuma no A pagar.
 *
 * @example usedMethodIds({ paymentMethodId: 2, paymentParts: [] }) // [2]
 */
export function usedMethodIds(
  order: Pick<CashDebt, 'paymentMethodId' | 'paymentParts'>,
): number[] {
  if (isSplitPayment(order))
    return order.paymentParts.map((part) => part.paymentMethodId);
  return order.paymentMethodId === null ? [] : [order.paymentMethodId];
}

/**
 * O motoboy volta com dinheiro desta entrega (2026-12-23): alguma forma é Dinheiro e ela não
 * foi paga antes. Não olha a etapa: isso é de quem dá o passo.
 *
 * @example owesCash(entregaEmDinheiro, (id) => id === 2) // true
 */
export function owesCash(
  order: CashDebt,
  isCash: (methodId: number) => boolean,
): boolean {
  if (order.type !== 'DELIVERY' || order.prepaid) return false;
  return usedMethodIds(order).some(isCash);
}
