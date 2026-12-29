import { useState } from 'react';
import type { CashApi } from '../../api/cash-api';
import type { Order } from '../../api/types';
import { useGuardedRun, type OrderActions } from '../use-order-actions';
import type { StepLock } from './use-step-lock';

/** O último passo dado no quadro, para o "#6 despachado · Desfazer" do topo e a tecla da linha na Lista. */
export interface LastStep {
  orderId: number;
  dayNumber: number;
  text: string;
}

export interface BoardActions extends OrderActions {
  /** "Motoboy acertou": o dinheiro da entrega voltou. */
  settle(order: Order): void;
  lastStep: LastStep | null;
  /** Volta o último passo; some depois de usado. */
  undo(): void;
  /** O quadro mudou de largura: as teclas de etapa esperam um instante (clique no vizinho). */
  hold(): void;
}

interface DoneStep {
  /** Como a API devolveu: o Desfazer parte do status novo. */
  order: Order;
  text: string;
}

/** Roda a chamada; com `text`, o passo dado passa a ter Desfazer. */
type RunStep = (
  order: Order,
  call: () => Promise<Order>,
  text?: string,
) => void;

type BoardSteps = Pick<
  BoardActions,
  'restore' | 'advance' | 'revert' | 'settle'
>;

const stepText = (order: Order): string =>
  order.type === 'DELIVERY' ? 'despachado' : 'entregue';

function boardSteps(cash: CashApi, step: RunStep): BoardSteps {
  // O status que a tela mostra vai junto: clique duplo vira 409, não pula etapa (2026-10-15).
  return {
    restore: (order) => step(order, () => cash.restoreOrder(order.id)),
    advance: (order) =>
      step(
        order,
        () => cash.advanceOrderStatus(order.id, order.status),
        stepText(order),
      ),
    revert: (order) =>
      step(order, () => cash.revertOrderStatus(order.id, order.status)),
    settle: (order) =>
      step(
        order,
        () => cash.settleOrderCash(order.id, order.status),
        'acertado',
      ),
  };
}

const lastStepOf = ({ order, text }: DoneStep): LastStep => ({
  orderId: order.id,
  dayNumber: order.dayNumber,
  text,
});

/** Ignora o 2º clique de um clique duplo, em qualquer pedido: o cartão de baixo pode ter subido. */
function unlessLocked(lock: StepLock, step: (order: Order) => void) {
  return (order: Order) => {
    if (lock.isLocked()) return;
    lock.hold();
    step(order);
  };
}

/**
 * As ações do quadro: as da lista de sempre, o acerto com o motoboy e o Desfazer da última. Cada
 * ação nova apaga o Desfazer anterior; a que falha não deixa nenhum.
 *
 * @example const actions = useBoardActions(cash, onChanged, useStepLock()); actions.advance(order);
 */
export function useBoardActions(
  cash: CashApi,
  onChanged: () => void,
  lock: StepLock,
): BoardActions {
  const { error, isBusy, run } = useGuardedRun(onChanged);
  const [done, setDone] = useState<DoneStep | null>(null);
  const steps = boardSteps(cash, (order, call, text) =>
    run(order, async () => {
      setDone(null);
      const saved = await call();
      if (text) setDone({ order: saved, text });
    }),
  );
  return {
    error,
    isBusy,
    ...steps,
    advance: unlessLocked(lock, steps.advance),
    settle: unlessLocked(lock, steps.settle),
    lastStep: done && lastStepOf(done),
    undo: () => done && unlessLocked(lock, steps.revert)(done.order),
    hold: lock.hold,
  };
}
