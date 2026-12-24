import { Check, Circle } from 'lucide-react';
import type { Order, OrderStatus, OrderType } from '../api/types';
import { useOrderStage } from './order-stage-context';
import { statusLabel, statusSteps, stepLabel } from './order-status-view';

type StepState = 'done' | 'current' | 'todo';

function stateOf(
  steps: readonly OrderStatus[],
  step: OrderStatus,
  current: OrderStatus,
): StepState {
  const diff = steps.indexOf(step) - steps.indexOf(current);
  if (diff === 0) return 'current';
  return diff < 0 ? 'done' : 'todo';
}

/**
 * Preparo › Saiu (balcão: Preparo › Entregue; 2026-11-08, card 8: entrega fecha em Saiu, e só
 * mostra Entregue se o pedido já estiver Entregue por fechamento/antigo): a etapa atual na cor dela,
 * as passadas com ✓. Na lista e no pop-up do pedido (2026-10-15). A bolinha das etapas por vir e
 * o rótulo em `span` servem à lista estreita (2026-10-30), que mostra por extenso só a atual (`order-pad.css`).
 *
 * @example <StatusTrack order={order} type="DELIVERY" />
 */
export function StatusTrack({
  order,
  type,
}: {
  order: Order;
  type: OrderType;
}) {
  const { wording } = useOrderStage();
  const steps = statusSteps(type, order.status);
  return (
    <ol
      className="status-track"
      aria-label={`Andamento do #${order.dayNumber}: ${statusLabel(order.status, wording)}`}
    >
      {steps.map((step) => {
        const state = stateOf(steps, step, order.status);
        return (
          <li
            key={step}
            data-state={state}
            data-status={step}
            aria-current={state === 'current' ? 'step' : undefined}
            title={stepLabel(step, wording)}
          >
            {state === 'done' && <Check aria-hidden />}
            {state === 'todo' && (
              <Circle aria-hidden className="status-todo-mark" />
            )}
            <span className="status-step-label">
              {stepLabel(step, wording)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
