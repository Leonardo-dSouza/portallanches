import { useState } from 'react';
import type { Order } from '../../api/types';
import type { OrdersView } from './BoardOrders';

/** O que a comanda visível mostra: o pedido novo, uma edição ou um acréscimo. */
export type SlotTarget =
  { mode: 'new' } | { mode: 'edit' | 'add'; order: Order };

interface OpenedOrder {
  night: string;
  from: OrdersView;
  target: Exclude<SlotTarget, { mode: 'new' }>;
}

export interface OrderSlots {
  target: SlotTarget;
  startEdit(order: Order, from: OrdersView): void;
  startAdd(order: Order, from: OrdersView): void;
  /** Salvou ou cancelou: volta ao pedido novo e diz onde a edição começou. */
  finish(): OrdersView | null;
}

/**
 * Qual comanda está à vista. O pedido novo fica guardado enquanto outro é editado; a edição vale só
 * na noite em que começou.
 *
 * @example const slots = useOrderSlots(day.closing.businessDate); slots.startEdit(order, 'board');
 */
export function useOrderSlots(night: string): OrderSlots {
  const [opened, setOpened] = useState<OpenedOrder | null>(null);
  const current = opened?.night === night ? opened : null;
  const start =
    (mode: 'edit' | 'add') =>
    (order: Order, from: OrdersView): void =>
      setOpened({ night, from, target: { mode, order } });
  return {
    target: current?.target ?? { mode: 'new' },
    startEdit: start('edit'),
    startAdd: start('add'),
    finish: () => {
      // O salvar que termina depois de outra edição abrir não pode fechar a nova.
      setOpened((now) => (now === opened ? null : now));
      return current?.from ?? null;
    },
  };
}
