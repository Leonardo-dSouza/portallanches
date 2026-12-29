import type { Order } from '../../api/types';
import { StepKey } from './StepKey';
import type { BoardActions } from './use-board-actions';

/**
 * A tecla da etapa na linha da Lista: anda com quem está em preparo e, no pedido que acabou de
 * andar, vira Desfazer. A linha não sai do lugar, então o clique errado se corrige ali mesmo.
 *
 * @example <ListStepKey order={order} actions={actions} />
 */
export function ListStepKey({
  order,
  actions,
}: {
  order: Order;
  actions: BoardActions;
}) {
  const { lastStep } = actions;
  if (order.status === 'PREPARING')
    return <StepKey order={order} actions={actions} />;
  if (lastStep?.orderId !== order.id) return null;
  return (
    <button
      type="button"
      className="button button-secondary board-undo-key"
      aria-label={`Desfazer: #${order.dayNumber} ${lastStep.text}`}
      disabled={actions.isBusy(order)}
      onClick={actions.undo}
    >
      Desfazer
    </button>
  );
}
