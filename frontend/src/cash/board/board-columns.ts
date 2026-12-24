import type { Order, OrderWaitLimits } from '../../api/types';
import { ALL_ORDERS, matchesCriteria } from '../order-filters';
import { waitLevel } from './wait-level';

/**
 * O que está há mais tempo na etapa primeiro; no empate, o lançado antes.
 *
 * @example oldestFirst([novo, antigo])[0] // antigo
 */
export function oldestFirst(orders: Order[]): Order[] {
  return [...orders].sort(
    (a, b) =>
      Date.parse(a.statusChangedAt) - Date.parse(b.statusChangedAt) ||
      a.id - b.id,
  );
}

/** Os que a cozinha ainda faz: o filtro Em preparo da lista (sem cancelado nem importado). */
function preparingOf(orders: Order[]): Order[] {
  const preparing = { ...ALL_ORDERS, status: 'preparing' } as const;
  return orders.filter((order) => matchesCriteria(order, preparing));
}

/**
 * As colunas Entrega e Balcão e iFood do quadro.
 *
 * @example boardColumns(day.orders).delivery.length // 6
 */
export function boardColumns(orders: Order[]): {
  delivery: Order[];
  counter: Order[];
} {
  const preparing = oldestFirst(preparingOf(orders));
  return {
    delivery: preparing.filter((order) => order.type === 'DELIVERY'),
    counter: preparing.filter((order) => order.type !== 'DELIVERY'),
  };
}

/**
 * Quantos estão em preparo e, desses, quantos atrasados.
 *
 * @example boardCounts(day.orders, now, limits) // { preparing: 9, late: 1 }
 */
export function boardCounts(
  orders: Order[],
  now: Date,
  limits: OrderWaitLimits,
): { preparing: number; late: number } {
  const preparing = preparingOf(orders);
  const late = preparing.filter(
    (order) => waitLevel(order.statusChangedAt, now, limits) === 'late',
  );
  return { preparing: preparing.length, late: late.length };
}
