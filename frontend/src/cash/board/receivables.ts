import { moneyToCents } from '../../api/money';
import type { Order, PaymentMethod } from '../../api/types';
import { openAccountsOf } from '../open-accounts';
import { isCanceled } from '../order-filters';
import { isSplitOrder } from '../split-payment';
import { oldestFirst } from './board-columns';

/** O dinheiro de uma entrega que está na rua. */
export interface CourierDebt {
  order: Order;
  cents: number;
  /** Pagamento dividido: `cents` é só a parte em dinheiro, não o pedido inteiro. */
  partial: boolean;
}

export interface Receivables {
  counter: Order[];
  courier: CourierDebt[];
  totalCents: number;
  /** Contas A pagar ainda em preparo: aparecem à parte, fora do total. */
  preparing: { orders: Order[]; cents: number };
}

const sumCents = (orders: Order[]): number =>
  orders.reduce((sum, order) => sum + moneyToCents(order.amount), 0);

/**
 * Quanto o motoboy traz de volta desta entrega; 0 quando não há acerto (não é entrega, já paga
 * ou sem Dinheiro). No dividido, só a parte em Dinheiro.
 *
 * @example cashDueCents(dividido80Dinheiro20Pix, methods) // 8000
 */
export function cashDueCents(order: Order, methods: PaymentMethod[]): number {
  if (order.type !== 'DELIVERY' || order.prepaid) return 0;
  const isCash = (id: number | null) =>
    methods.find((method) => method.id === id)?.isCash ?? false;
  if (!isSplitOrder(order))
    return isCash(order.paymentMethodId) ? moneyToCents(order.amount) : 0;
  return order.paymentParts
    .filter((part) => isCash(part.paymentMethodId))
    .reduce((sum, part) => sum + moneyToCents(part.amount), 0);
}

/**
 * Entrega despachada cujo dinheiro ainda não voltou: tem a tecla "Motoboy acertou". Espelha o
 * `cash-settlement` do backend.
 *
 * @example awaitsCourierCash(entregaEmDinheiroNaRua, methods) // true
 */
export function awaitsCourierCash(
  order: Order,
  methods: PaymentMethod[],
): boolean {
  if (isCanceled(order) || order.status !== 'OUT_FOR_DELIVERY') return false;
  return cashDueCents(order, methods) > 0;
}

/**
 * A coluna A receber: contas do balcão já entregues e o dinheiro que está com o motoboy.
 *
 * @example receivablesOf(day.orders, day.paymentMethods).totalCents // 11410
 */
export function receivablesOf(
  orders: Order[],
  methods: PaymentMethod[],
): Receivables {
  const accounts = oldestFirst(openAccountsOf(orders));
  const counter = accounts.filter((order) => order.status !== 'PREPARING');
  const preparing = accounts.filter((order) => order.status === 'PREPARING');
  const courier = oldestFirst(orders)
    .filter((order) => awaitsCourierCash(order, methods))
    .map((order) => ({
      order,
      cents: cashDueCents(order, methods),
      partial: isSplitOrder(order),
    }));
  const courierCents = courier.reduce((sum, debt) => sum + debt.cents, 0);
  return {
    counter,
    courier,
    totalCents: sumCents(counter) + courierCents,
    preparing: { orders: preparing, cents: sumCents(preparing) },
  };
}
