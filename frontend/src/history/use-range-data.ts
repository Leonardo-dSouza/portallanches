import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from '../api/error-message';
import type { DateRange } from '../api/types';

interface Outcome<T> {
  rangeKey: string;
  data: T | null;
  error: string | null;
}

export interface RangeDataState<T> {
  data: T | null;
  error: string | null;
  /** Só é `true` quando o período mudou; `reload` mantém a tela anterior. */
  loading: boolean;
  reload(): void;
}

/** A última resposta, marcada com o período que a pediu; a de um período antigo é descartada. */
function useRangeOutcome<T>(
  load: (range: DateRange) => Promise<T>,
  range: DateRange | null,
  rangeKey: string,
  attempt: number,
): Outcome<T> | null {
  const [outcome, setOutcome] = useState<Outcome<T> | null>(null);
  const from = range?.from;
  const to = range?.to;
  useEffect(() => {
    if (!from || !to) return;
    let active = true;
    load({ from, to }).then(
      (data) => active && setOutcome({ rangeKey, data, error: null }),
      (failure) =>
        active &&
        setOutcome({ rangeKey, data: null, error: errorMessage(failure) }),
    );
    return () => {
      active = false;
    };
  }, [load, from, to, rangeKey, attempt]);
  return outcome;
}

/** O que a tela mostra: a resposta só vale se for do período pedido agora. */
function rangeStateOf<T>(
  outcome: Outcome<T> | null,
  rangeKey: string,
  searching: boolean,
): Omit<RangeDataState<T>, 'reload'> {
  const current = outcome?.rangeKey === rangeKey ? outcome : null;
  return {
    data: current?.data ?? null,
    error: current?.error ?? null,
    loading: searching && current === null,
  };
}

/**
 * Carrega os dados de um período (histórico, análise). Respostas de períodos antigos são
 * descartadas (o admin troca de atalho mais rápido que a API responde). `range: null` =
 * período inválido, não busca. `load` precisa ser estável (`useMemo`/`useCallback`): quando
 * ele muda (ex.: outro filtro), a busca é refeita.
 *
 * @example const { data } = useRangeData(analytics.report, { from: '2026-09-01', to: '2026-09-30' });
 */
export function useRangeData<T>(
  load: (range: DateRange) => Promise<T>,
  range: DateRange | null,
  /** O que mais muda a busca além das datas (ex.: o dia da semana), para não mostrar resposta velha. */
  variant = '',
): RangeDataState<T> {
  const [attempt, setAttempt] = useState(0);
  const rangeKey = `${range?.from}|${range?.to}|${variant}`;
  const outcome = useRangeOutcome(load, range, rangeKey, attempt);
  const reload = useCallback(() => setAttempt((count) => count + 1), []);
  return { ...rangeStateOf(outcome, rangeKey, range !== null), reload };
}
