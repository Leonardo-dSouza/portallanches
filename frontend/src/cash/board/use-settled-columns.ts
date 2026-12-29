import { useCallback, useEffect, useState } from 'react';
import {
  isAnyOpen,
  isSameColumns,
  mapColumns,
  type ColumnId,
  type OpenColumns,
} from './open-columns';

/** Quanto o caixa precisa ficar parado para as colunas mudarem de largura. */
export const SETTLE_MS = 1500;

const ACTIVITY = ['pointermove', 'pointerdown', 'keydown', 'wheel'] as const;

const ALL_CLOSED = mapColumns(() => false);

interface ColumnsState {
  /** O que a última arrumação decidiu. */
  settled: OpenColumns;
  /** Vazias que a pessoa abriu com um clique na faixa. */
  byHand: OpenColumns;
}

export interface SettledColumns {
  /** As colunas abertas na tela agora. */
  shown: OpenColumns;
  expand(id: ColumnId): void;
  collapse(id: ColumnId): void;
}

const visibleOf = ({ settled, byHand }: ColumnsState): OpenColumns =>
  mapColumns((id) => settled[id] || byHand[id]);

/** O que pode mudar sem esperar, porque nenhuma tecla à vista sai do lugar. */
function follow(state: ColumnsState, open: OpenColumns): ColumnsState {
  const { settled, byHand } = state;
  // Quadro todo vazio: não há coluna para se mexer, e o pedido novo não pode ficar escondido.
  if (!isAnyOpen(visibleOf(state)))
    return isAnyOpen(open) ? { settled: open, byHand } : state;
  const filled = mapColumns((id) => byHand[id] && open[id]);
  if (!isAnyOpen(filled)) return state;
  // Aberta à mão e agora com pedido: passa a ser uma coluna comum.
  return {
    settled: mapColumns((id) => settled[id] || filled[id]),
    byHand: mapColumns((id) => byHand[id] && !filled[id]),
  };
}

/** Chama `onQuiet` uma vez, depois de `ms` sem mouse nem teclado; devolve a limpeza. */
function whenQuiet(ms: number, onQuiet: () => void): () => void {
  let timer = setTimeout(onQuiet, ms);
  const restart = () => {
    clearTimeout(timer);
    timer = setTimeout(onQuiet, ms);
  };
  for (const name of ACTIVITY) document.addEventListener(name, restart, true);
  return () => {
    clearTimeout(timer);
    for (const name of ACTIVITY)
      document.removeEventListener(name, restart, true);
  };
}

/** Arruma as colunas quando o que está na tela não bate com `open` e o caixa ficou parado. */
function useSettleWhenQuiet(
  settled: OpenColumns,
  open: OpenColumns,
  ms: number,
  settle: (open: OpenColumns) => void,
): void {
  const { delivery, counter, due } = open;
  const pending = !isSameColumns(settled, open);
  useEffect(() => {
    if (!pending) return;
    return whenQuiet(ms, () => settle({ delivery, counter, due }));
  }, [pending, delivery, counter, due, ms, settle]);
}

/**
 * As colunas abertas do Quadro, sem mudar de largura debaixo do mouse (2026-12-28): a que esvaziou
 * ou recebeu o primeiro pedido espera o caixa ficar parado. O clique na faixa ou no título vale na
 * hora.
 *
 * @example const { shown, expand } = useSettledColumns(openColumns(columns, due));
 */
export function useSettledColumns(
  open: OpenColumns,
  ms = SETTLE_MS,
): SettledColumns {
  const [state, setState] = useState({ settled: open, byHand: ALL_CLOSED });
  const current = follow(state, open);
  if (current !== state) setState(current);
  const settle = useCallback(
    (settled: OpenColumns) => setState((now) => ({ ...now, settled })),
    [],
  );
  useSettleWhenQuiet(current.settled, open, ms, settle);
  return {
    shown: visibleOf(current),
    expand: (id) =>
      setState((now) => ({ ...now, byHand: { ...now.byHand, [id]: true } })),
    collapse: (id) =>
      setState((now) => ({
        settled: { ...now.settled, [id]: false },
        byHand: { ...now.byHand, [id]: false },
      })),
  };
}
