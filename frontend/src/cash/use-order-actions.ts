import { useState } from 'react';
import { ApiError } from '../api/api-client';
import type { CashApi } from '../api/cash-api';
import { errorMessage } from '../api/error-message';
import type { Order } from '../api/types';

export interface OrderActions {
  /** Recusa da última ação (ex.: 403 num dia fechado); some na próxima que der certo. */
  error: string | null;
  /** O pedido tem uma ação em andamento: as teclas dele ficam travadas (sem clique duplo). */
  isBusy(order: Order): boolean;
  /** Só o admin: desfaz o cancelamento. */
  restore(order: Order): void;
  advance(order: Order): void;
  revert(order: Order): void;
}

/** 409 = a lista estava velha (outro clique ou outra tela já mudou o pedido). */
const isStale = (failure: unknown) =>
  failure instanceof ApiError && failure.status === 409;

/** Liga e desliga o "em andamento" de um pedido sem mexer no conjunto de antes. */
function toggled(
  ids: ReadonlySet<number>,
  id: number,
  on: boolean,
): ReadonlySet<number> {
  const next = new Set(ids);
  if (on) next.add(id);
  else next.delete(id);
  return next;
}

export interface GuardedRun {
  error: string | null;
  isBusy(order: Order): boolean;
  run(order: Order, action: () => Promise<unknown>): void;
}

/**
 * Uma ação por pedido de cada vez; sucesso ou 409 (lista velha) recarregam o dia.
 *
 * @example const { run } = useGuardedRun(onChanged); run(order, () => cash.restoreOrder(order.id));
 */
export function useGuardedRun(onChanged: () => void): GuardedRun {
  const [error, setError] = useState<string | null>(null);
  const [busyIds, setBusyIds] = useState<ReadonlySet<number>>(new Set());
  const mark = (id: number, on: boolean) =>
    setBusyIds((current) => toggled(current, id, on));
  const run = async (order: Order, action: () => Promise<unknown>) => {
    mark(order.id, true);
    try {
      await action();
      setError(null);
      onChanged();
    } catch (failure) {
      setError(errorMessage(failure));
      if (isStale(failure)) onChanged();
    }
    mark(order.id, false);
  };
  const isBusy = (order: Order) => busyIds.has(order.id);
  return {
    error,
    isBusy,
    run: (order, action) => void (isBusy(order) || run(order, action)),
  };
}

/**
 * Ações da lista de pedidos: desfazer o cancelamento e mudar o status; depois de cada uma o dia
 * recarrega. Cancelar tem janela própria (`CancelOrderDialog`).
 *
 * @example const actions = useOrderActions(cash, onChanged); actions.advance(order);
 */
export function useOrderActions(
  cash: CashApi,
  onChanged: () => void,
): OrderActions {
  const { error, isBusy, run } = useGuardedRun(onChanged);
  return {
    error,
    isBusy,
    restore: (order) => run(order, () => cash.restoreOrder(order.id)),
    // O status que a lista mostra vai junto: clique duplo vira 409, não pula etapa (2026-10-15).
    advance: (order) =>
      run(order, () => cash.advanceOrderStatus(order.id, order.status)),
    revert: (order) =>
      run(order, () => cash.revertOrderStatus(order.id, order.status)),
  };
}
