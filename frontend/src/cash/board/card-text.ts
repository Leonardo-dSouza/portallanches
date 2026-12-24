import { typedMoney } from '../../api/money';
import type { Order } from '../../api/types';
import { describeOrder, paymentText } from '../order-description';
import { formatOrderTime } from '../order-time';
import { paymentTagOf } from '../payment-tag';
import { isSplitOrder } from '../split-payment';
import type { CashDay } from '../use-cash-day';

type DayCatalog = Pick<CashDay, 'paymentMethods' | 'zones'>;

/** A forma e se já está pago; no dividido e no fiado, o texto inteiro da janela do pedido. */
function methodText(order: Order, day: DayCatalog): string {
  if (isSplitOrder(order) || order.fiado) return paymentText(order, day);
  const { method } = describeOrder(order, day);
  // O iFood já recebeu do cliente: "pago" ali não diz nada.
  if (order.type === 'IFOOD') return method;
  return paymentTagOf(order, day)?.tone === 'paid' ? `${method}, pago` : method;
}

/**
 * O pagamento em poucas palavras no cartão do quadro, com o troco que o motoboy leva.
 *
 * @example cardPaymentText(entregaDoPaulo, day) // 'Dinheiro, troco p/ 150'
 */
export function cardPaymentText(order: Order, day: DayCatalog): string {
  const method = methodText(order, day);
  if (!order.changeFor) return method;
  return `${method}, troco p/ ${typedMoney(order.changeFor).replace(/,00$/, '')}`;
}

/**
 * Para onde vai: o bairro, comer aqui ou viagem, ou o número (e o nome) do iFood.
 *
 * @example cardPlaceText(entregaDaMarina, day) // 'Centro'
 */
export function cardPlaceText(order: Order, day: DayCatalog): string {
  if (order.type === 'DELIVERY') return describeOrder(order, day).neighborhood;
  if (order.type === 'IFOOD') {
    const code = order.ifoodCode ? `nº ${order.ifoodCode}` : null;
    return [code, order.customerName].filter(Boolean).join(', ');
  }
  return order.diningOption === 'EAT_IN' ? 'comer aqui' : 'viagem';
}

/** @example clockText('2026-09-22T23:25:00Z') // '20h25' */
export function clockText(at: string): string {
  return formatOrderTime(at).replace(':', 'h');
}
