import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from '../api/error-message';
import type { StockApi } from '../api/stock-api';
import type { SupplyApi } from '../api/supply-api';
import type { StockItem, SupplySection } from '../api/types';

export interface StockData {
  items: StockItem[];
  /** Seções na ordem da prateleira, para filtrar e agrupar a lista. */
  sections: SupplySection[];
}

export interface StockDataState {
  data: StockData | null;
  error: string | null;
  reload(): void;
}

/**
 * Situação do estoque e seções numa carga só; `reload` depois de cada ajuste.
 *
 * @example const { data, reload } = useStockData(stockApi, supplyApi);
 */
export function useStockData(
  stock: StockApi,
  supplies: SupplyApi,
): StockDataState {
  const [state, setState] = useState<Omit<StockDataState, 'reload'>>({
    data: null,
    error: null,
  });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    Promise.all([stock.listStock(), supplies.listSections()]).then(
      ([items, sections]) =>
        current && setState({ data: { items, sections }, error: null }),
      (failure) =>
        current && setState({ data: null, error: errorMessage(failure) }),
    );
    return () => {
      current = false;
    };
  }, [stock, supplies, attempt]);
  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, reload };
}
