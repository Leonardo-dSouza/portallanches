import type { OrderType } from '../api/types';

/**
 * O nome de cada tipo de pedido na tela e na comanda impressa. Era repetido na linha da lista, no
 * formulário e na impressão; os filtros da lista (2026-12-17) usam o mesmo.
 *
 * @example ORDER_TYPE_LABEL.COUNTER // 'Balcão'
 */
export const ORDER_TYPE_LABEL: Readonly<Record<OrderType, string>> = {
  COUNTER: 'Balcão',
  DELIVERY: 'Entrega',
  IFOOD: 'iFood',
};
