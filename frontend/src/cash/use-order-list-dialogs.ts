import { useState } from 'react';
import type { Order } from '../api/types';
import type { CashDay } from './use-cash-day';

/** O que a tela do Caixa faz quando a lista pede acrescentar, editar ou recarregar. */
export interface OrderListParent {
  onAdd(order: Order): void;
  onEdit(order: Order): void;
  onChanged(): void;
}

/** As janelas da lista de pedidos: o pop-up do pedido, o cancelar e o receber A pagar. */
export interface OrderListDialogs {
  viewing: Order | null;
  setViewing(order: Order | null): void;
  canceling: Order | null;
  setCanceling(order: Order | null): void;
  receivingOpen: Order | null;
  setReceivingOpen(order: Order | null): void;
  /** Cancelado ou recebido: fecha a janela e recarrega o dia. */
  canceled(): void;
  receivedOpen(): void;
  /** As teclas do pop-up: fecham o pop-up antes de seguir. */
  fromDetails: Record<
    'add' | 'edit' | 'cancel' | 'receiveOpen',
    (order: Order) => void
  >;
}

type Setter = (order: Order | null) => void;

function closedThen(setter: Setter, onChanged: () => void) {
  return () => {
    setter(null);
    onChanged();
  };
}

function detailsKeys(
  setViewing: Setter,
  parent: OrderListParent,
  open: { cancel: Setter; receiveOpen: Setter },
): OrderListDialogs['fromDetails'] {
  const after = (next: (order: Order) => void) => (order: Order) => {
    setViewing(null);
    next(order);
  };
  return {
    add: after(parent.onAdd),
    edit: after(parent.onEdit),
    cancel: after(open.cancel),
    receiveOpen: after(open.receiveOpen),
  };
}

/**
 * Qual pedido está aberto em cada janela da lista do Caixa.
 *
 * @example const dialogs = useOrderListDialogs(day, { onAdd, onEdit, onChanged });
 */
export function useOrderListDialogs(
  day: CashDay,
  parent: OrderListParent,
): OrderListDialogs {
  // O id, não o pedido: depois de mudar o status a lista recarrega e o pop-up mostra o novo.
  const [viewingId, setViewingId] = useState<number | null>(null);
  const [canceling, setCanceling] = useState<Order | null>(null);
  const [receivingOpen, setReceivingOpen] = useState<Order | null>(null);
  const setViewing = (order: Order | null) => setViewingId(order?.id ?? null);
  const open = { cancel: setCanceling, receiveOpen: setReceivingOpen };
  return {
    viewing: day.orders.find((order) => order.id === viewingId) ?? null,
    setViewing,
    canceling,
    setCanceling,
    receivingOpen,
    setReceivingOpen,
    canceled: closedThen(setCanceling, parent.onChanged),
    receivedOpen: closedThen(setReceivingOpen, parent.onChanged),
    fromDetails: detailsKeys(setViewing, parent, open),
  };
}
