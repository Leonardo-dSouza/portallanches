import { ChevronRight, Undo2 } from 'lucide-react';
import type { Order } from '../api/types';
import { useOrderStage } from './order-stage-context';
import {
  canRevert,
  elapsedLabel,
  nextStatus,
  showsElapsed,
  statusLabel,
} from './order-status-view';
import { StatusTrack } from './StatusTrack';
import type { OrderActions } from './use-order-actions';
import { FormError } from '../components/FormError';

interface OrderStatusControlProps {
  order: Order;
  actions: OrderActions;
  /** Dia fechado ou pedido cancelado: só mostra. */
  locked: boolean;
  now: Date;
}

type StepKeysProps = Omit<OrderStatusControlProps, 'locked' | 'now'>;

/** A tecla da próxima etapa: a da trilha ou, no layout novo, o acerto da entrega em Dinheiro. */
function NextStepKey({ order, actions }: StepKeysProps) {
  const { wording, canSettle, settle } = useOrderStage();
  const next = nextStatus(order);
  const busy = actions.isBusy(order);
  if (next)
    return (
      <button
        type="button"
        className="status-next"
        data-status={next}
        // Abriu o pedido para andar com ele: o Enter já marca a próxima etapa.
        data-autofocus
        disabled={busy}
        aria-busy={busy}
        onClick={() => actions.advance(order)}
      >
        Marcar como {statusLabel(next, wording)}
        <ChevronRight aria-hidden />
      </button>
    );
  if (!canSettle(order)) return null;
  // Sem o foco: um Enter à toa não pode dizer que o dinheiro voltou.
  return (
    <button
      type="button"
      className="status-next"
      data-status="DELIVERED"
      disabled={busy}
      aria-busy={busy}
      onClick={() => settle(order)}
    >
      Motoboy acertou
    </button>
  );
}

function StepKeys({ order, actions }: StepKeysProps) {
  return (
    <div className="status-control-actions">
      <NextStepKey order={order} actions={actions} />
      {canRevert(order) && (
        <button
          type="button"
          className="button-ghost button-sm"
          disabled={actions.isBusy(order)}
          onClick={() => actions.revert(order)}
        >
          <Undo2 aria-hidden />
          Voltar um passo
        </button>
      )}
    </div>
  );
}

/**
 * O andamento no pop-up do pedido (2026-10-16): a trilha, a tecla da próxima etapa (com o foco,
 * para clicar no pedido e dar Enter) e "Voltar um passo" para o clique errado.
 */
export function OrderStatusControl(props: OrderStatusControlProps) {
  const { order, actions, locked, now } = props;
  if (order.type === null) return null;
  return (
    <section className="status-control" aria-label="Andamento do pedido">
      <div className="status-control-head">
        <StatusTrack order={order} type={order.type} />
        {showsElapsed(order) && (
          <span className="status-since">
            {elapsedLabel(order.statusChangedAt, now)}
          </span>
        )}
      </div>
      {!locked && <StepKeys order={order} actions={actions} />}
      <FormError message={actions.error} />
    </section>
  );
}
