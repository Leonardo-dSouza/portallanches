import type { ItemRef, StockCardRow } from '../contracts/answer-parts.js';
import type { AssistantTool, ToolCall } from '../contracts/assistant-tool.js';
import {
  notFound,
  pickSupplies,
  type SupplyNotFound,
  type SupplyTarget,
} from './supply-pick.js';
import type {
  StockReader,
  StockRow,
  SupplyCatalogReader,
  SupplyItem,
} from './tool-reads.js';

export const STOCK_FILTERS = [
  'todos',
  'abaixo_do_minimo',
  'vencendo',
  'sem_saldo',
] as const;

export type StockFilter = (typeof STOCK_FILTERS)[number];

/** Sem busca nem id: o estoque inteiro, com o filtro. */
export type StockStatusInput = SupplyTarget & { filtro: StockFilter };

export type StockStatusOutput =
  | {
      found: true;
      rows: StockCardRow[];
      total: number;
      truncated: boolean;
      leftOut: ItemRef[];
    }
  | SupplyNotFound;

const MAX_ITEMS = 40;

const FILTERS: Record<StockFilter, (row: StockCardRow) => boolean> = {
  todos: () => true,
  abaixo_do_minimo: (row) => row.flags.belowMin,
  vencendo: (row) => row.flags.expiringSoon || row.flags.expired,
  sem_saldo: (row) => row.flags.outOfStock,
};

const trackedRow = (row: StockRow): StockCardRow => ({
  supplyId: row.supplyId,
  name: row.name,
  countUnit: row.countUnit,
  tracked: true,
  quantity: row.quantity,
  minStock: row.minStock,
  nextExpiry: row.nextExpiry,
  flags: { ...row.flags },
});

const NO_FLAGS = {
  expired: false,
  expiringSoon: false,
  belowMin: false,
  outOfStock: false,
  oversold: false,
};

/** Insumo sem controle de estoque: aparece marcado, sem saldo (não some da resposta). */
const untrackedRow = (supply: SupplyItem): StockCardRow => ({
  supplyId: supply.id,
  name: supply.name,
  countUnit: supply.countUnit,
  tracked: false,
  quantity: null,
  minStock: null,
  nextExpiry: null,
  flags: { ...NO_FLAGS },
});

function rowsFor(
  found: readonly SupplyItem[],
  stock: readonly StockRow[],
): StockCardRow[] {
  return found.map((supply) => {
    const row = stock.find((item) => item.supplyId === supply.id);
    return row ? trackedRow(row) : untrackedRow(supply);
  });
}

/**
 * Saldo do estoque agora: todos, abaixo do mínimo, vencendo ou sem saldo, ou os insumos de uma busca ("pão"
 * = os 5 pães, os sem controle marcados).
 *
 * @example await tool.handle(call) // { found: true, rows: [{ name: 'Pão de hambúrguer', tracked: true, quantity: '20', ... }] }
 */
export class GetStockStatusTool implements AssistantTool<
  StockStatusInput,
  StockStatusOutput
> {
  readonly name = 'get_stock_status';

  constructor(
    private readonly stock: StockReader,
    private readonly catalog: SupplyCatalogReader,
  ) {}

  async handle(call: ToolCall<StockStatusInput>): Promise<StockStatusOutput> {
    const { filtro, ...target } = call.input();
    const stock = await this.stock.list();
    const listAll = target.busca === undefined && target.insumoId === undefined;
    if (listAll) return listed(stock.map(trackedRow), filtro, []);
    const picked = pickSupplies(target, await this.catalog.supplies());
    if (!picked || picked.found.length === 0) {
      return notFound(target, picked ?? NOTHING);
    }
    return listed(rowsFor(picked.found, stock), filtro, picked.leftOut);
  }
}

const NOTHING = { found: [], leftOut: [], suggestions: [] };

function listed(
  rows: StockCardRow[],
  filtro: StockFilter,
  leftOut: ItemRef[],
): StockStatusOutput {
  const kept = rows.filter(FILTERS[filtro]);
  return {
    found: true,
    rows: kept.slice(0, MAX_ITEMS),
    total: kept.length,
    truncated: kept.length > MAX_ITEMS,
    leftOut,
  };
}
