import type { ApiClient } from './api-client';
import type {
  StockCountItem,
  StockItem,
  SupplyMovementKind,
  SupplyMovementsReport,
} from './types';

export interface StockMovementsQuery {
  from?: string;
  to?: string;
  kind?: SupplyMovementKind;
}

/** Estoque: situação, ajustes e movimentações (caixa e admin). */
export interface StockApi {
  listStock(): Promise<StockItem[]>;
  /** Ajuste por sobrescrita: o saldo de cada insumo contado passa a ser o informado. */
  saveCounts(items: StockCountItem[]): Promise<void>;
  /** Movimentações de um insumo com saldo acumulado e filtros. */
  getMovements(
    supplyId: number,
    query?: StockMovementsQuery,
  ): Promise<SupplyMovementsReport>;
}

/** @example await createStockApi(api).saveCounts([{ supplyId: 3, status: 'COUNTED', quantity: '8' }]); */
export function createStockApi(api: ApiClient): StockApi {
  return {
    listStock: () => api.request('GET', '/stock'),
    saveCounts: (items) => api.request('POST', '/stock/counts', { items }),
    getMovements: (supplyId, query) => {
      const search = new URLSearchParams();
      if (query?.from) search.set('from', query.from);
      if (query?.to) search.set('to', query.to);
      if (query?.kind) search.set('kind', query.kind);
      const qs = search.toString();
      return api.request(
        'GET',
        `/stock/supplies/${supplyId}/movements${qs ? `?${qs}` : ''}`,
      );
    },
  };
}
