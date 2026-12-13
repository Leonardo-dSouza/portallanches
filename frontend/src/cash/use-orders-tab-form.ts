import { useState } from 'react';
import type { Order } from '../api/types';

/** Qual pedido a comanda da aba Pedidos mostra: novo, editando um ou acrescentando a um. */
export interface OrdersTabForm {
  editing: Order | null;
  adding: Order | null;
  /** Muda quando troca o pedido: remonta a comanda (nada de um pedido passa ao outro). */
  formKey: string;
  /** O pedido que a comanda está mexendo, marcado na lista. */
  editingId: number | null;
  startEdit(order: Order): void;
  startAdd(order: Order): void;
  cancel(): void;
  /** Salvou: volta à comanda nova e recarrega o dia. */
  saved(): void;
}

function formKeyOf(editing: Order | null, adding: Order | null): string {
  if (adding) return `add-${adding.id}`;
  return editing ? `edit-${editing.id}` : 'novo';
}

/**
 * Editar e acrescentar são exclusivos: abrir um fecha o outro.
 *
 * @example const form = useOrdersTabForm(onChanged); <OrderForm key={form.formKey} … />
 */
export function useOrdersTabForm(onChanged: () => void): OrdersTabForm {
  const [editing, setEditing] = useState<Order | null>(null);
  const [adding, setAdding] = useState<Order | null>(null);
  const show = (edit: Order | null, add: Order | null) => {
    setEditing(edit);
    setAdding(add);
  };
  return {
    editing,
    adding,
    formKey: formKeyOf(editing, adding),
    editingId: adding?.id ?? editing?.id ?? null,
    startEdit: (order) => show(order, null),
    startAdd: (order) => show(null, order),
    cancel: () => show(null, null),
    saved: () => {
      show(null, null);
      onChanged();
    },
  };
}
