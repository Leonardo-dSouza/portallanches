import type { Order } from '../../api/types';

/**
 * O pedido sem a etapa, para saber se ele mudou desde que a edição abriu. Despachar não muda nada
 * do que a comanda edita.
 *
 * @example orderContent(opened) === orderContent(current) // false: foi recebido enquanto isso
 */
export function orderContent(order: Order): string {
  return JSON.stringify({
    ...order,
    status: undefined,
    statusChangedAt: undefined,
  });
}
