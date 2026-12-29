import type { ReactNode } from 'react';
import type { Order } from '../api/types';
import { elapsedLabel, showsElapsed } from './order-status-view';
import { StatusTrack } from './StatusTrack';

interface OrderStatusCellProps {
  order: Order;
  /** Hora atual (renovada pela lista): o "há 12 min". */
  now: Date;
  /** Layout novo: a tecla Despachar, Entregar ou Desfazer ao lado da etapa. */
  stepKey?: ReactNode;
}

/**
 * Andamento do pedido na lista: só mostra a trilha e há quanto tempo está na etapa. Mudar o
 * status é no pop-up do pedido (2026-10-16: como a tela do pedido do Consumer; um clique solto
 * na lista mudava sem querer). No layout novo a linha tem a tecla da etapa, com Desfazer no lugar
 * dela depois do clique (escolha do usuário, 2026-12-28).
 */
export function OrderStatusCell({ order, now, stepKey }: OrderStatusCellProps) {
  if (order.type === null) return <td data-label="Status">—</td>;
  if (order.canceledAt)
    return (
      <td className="order-status-cell" data-label="Status">
        <span className="tag" data-kind="CANCELED">
          Cancelado
        </span>
      </td>
    );
  return (
    <td className="order-status-cell" data-label="Status">
      <StatusTrack order={order} type={order.type} />
      {showsElapsed(order) && (
        <span className="status-since">
          {elapsedLabel(order.statusChangedAt, now)}
        </span>
      )}
      {stepKey}
    </td>
  );
}
