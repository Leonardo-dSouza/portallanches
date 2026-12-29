import type { Order } from '../../api/types';
import type { BoardActions } from './use-board-actions';

/**
 * A tecla que anda com o pedido em preparo: Despachar na entrega, Entregar no balcão e no iFood.
 * A mesma no cartão do Quadro e na linha da Lista.
 *
 * @example <StepKey order={order} actions={actions} />
 */
export function StepKey({
  order,
  actions,
}: {
  order: Order;
  actions: BoardActions;
}) {
  const busy = actions.isBusy(order);
  return (
    <button
      type="button"
      className="button board-step-key"
      disabled={busy}
      aria-busy={busy}
      onClick={() => actions.advance(order)}
    >
      {order.type === 'DELIVERY' ? 'Despachar' : 'Entregar'}
    </button>
  );
}
