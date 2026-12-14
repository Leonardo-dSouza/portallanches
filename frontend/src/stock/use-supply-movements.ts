import { useEffect, useState } from 'react';
import { errorMessage } from '../api/error-message';
import type { StockApi } from '../api/stock-api';
import type {
  DateRange,
  SupplyMovementKind,
  SupplyMovementsReport,
} from '../api/types';
import { addDays, parseDateKey, toDateKey } from '../history/date-keys';

const DEFAULT_DAYS = 30;

function initialRange(today: string): DateRange {
  const parsed = parseDateKey(today) ?? new Date();
  return {
    from: toDateKey(addDays(parsed, -DEFAULT_DAYS)),
    to: today,
  };
}

export interface SupplyMovementsState {
  range: DateRange;
  setRange(range: DateRange): void;
  kind: SupplyMovementKind | '';
  setKind(kind: SupplyMovementKind | ''): void;
  report: SupplyMovementsReport | null;
  loading: boolean;
  error: string | null;
}

type MovementsReport = Pick<SupplyMovementsState, 'report' | 'error'>;

interface MovementsView {
  setReport(report: SupplyMovementsReport): void;
  setError(error: string | null): void;
}

/** Mostra a resposta só se o filtro ainda for o atual; a falha mantém a lista anterior. */
function showMovements(
  request: Promise<SupplyMovementsReport>,
  isCurrent: () => boolean,
  view: MovementsView,
): void {
  request.then(
    (data) => {
      if (!isCurrent()) return;
      view.setReport(data);
      view.setError(null);
    },
    (failure) => {
      if (!isCurrent()) return;
      view.setError(errorMessage(failure));
    },
  );
}

/** Busca de novo a cada filtro; resposta de um filtro antigo é descartada. */
function useMovementsReport(
  stock: StockApi,
  supplyId: number,
  range: DateRange,
  kind: SupplyMovementKind | '',
): MovementsReport {
  const [report, setReport] = useState<SupplyMovementsReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    const filter = { from: range.from, to: range.to, kind: kind || undefined };
    showMovements(stock.getMovements(supplyId, filter), () => current, {
      setReport,
      setError,
    });
    return () => {
      current = false;
    };
  }, [stock, supplyId, range.from, range.to, kind]);
  return { report, error };
}

/**
 * Consulta de movimentações de um insumo com filtros de período e tipo.
 *
 * @example const state = useSupplyMovements(stock, 3, '2026-11-05');
 */
export function useSupplyMovements(
  stock: StockApi,
  supplyId: number,
  today: string,
): SupplyMovementsState {
  const [range, setRange] = useState<DateRange>(() => initialRange(today));
  const [kind, setKind] = useState<SupplyMovementKind | ''>('');
  const { report, error } = useMovementsReport(stock, supplyId, range, kind);
  return {
    range,
    setRange,
    kind,
    setKind,
    report,
    loading: report === null && error === null,
    error,
  };
}
