import { useCallback, useEffect, useState } from 'react';
import {
  isAnyOpen,
  isSameColumns,
  mapColumns,
  type ColumnId,
  type OpenColumns,
} from './open-columns';
import { SETTLE_MS, whenQuiet } from './when-quiet';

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

/** Recolhida só enquanto vazia: a que recebeu pedido abre sem esperar e vira uma coluna comum. */
function openFilled(state: ColumnsState, open: OpenColumns): ColumnsState {
  const { settled, byHand } = state;
  const filled = mapColumns((id) => open[id] && !settled[id]);
  if (!isAnyOpen(filled)) return state;
  return {
    settled: mapColumns((id) => settled[id] || filled[id]),
    byHand: mapColumns((id) => byHand[id] && !filled[id]),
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
 * espera o caixa ficar parado para recolher. A que recebeu pedido abre na hora (2026-12-29: com o
 * mouse andando, o pedido novo ficava escondido na faixa), como o clique na faixa ou no título.
 *
 * @example const { shown, expand } = useSettledColumns(openColumns(columns, due));
 */
export function useSettledColumns(
  open: OpenColumns,
  ms = SETTLE_MS,
): SettledColumns {
  const [state, setState] = useState({ settled: open, byHand: ALL_CLOSED });
  const current = openFilled(state, open);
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
