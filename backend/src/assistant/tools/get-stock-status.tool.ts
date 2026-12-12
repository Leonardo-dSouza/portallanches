import type { AssistantTool, ToolCall } from '../contracts/assistant-tool.js';
import type { StockReader, StockRow } from './tool-reads.js';

export const STOCK_FILTERS = [
  'todos',
  'abaixo_do_minimo',
  'vencendo',
  'sem_saldo',
] as const;

export type StockFilter = (typeof STOCK_FILTERS)[number];

export type StockStatusInput = { filtro: StockFilter; insumoId: number | null };

export type StockStatusOutput = {
  items: StockRow[];
  total: number;
  truncated: boolean;
};

const MAX_ITEMS = 40;

const FILTERS: Record<StockFilter, (row: StockRow) => boolean> = {
  todos: () => true,
  abaixo_do_minimo: (row) => row.flags.belowMin,
  vencendo: (row) => row.flags.expiringSoon || row.flags.expired,
  sem_saldo: (row) => row.flags.outOfStock,
};

const rowView = (row: StockRow): StockRow => ({
  supplyId: row.supplyId,
  name: row.name,
  countUnit: row.countUnit,
  quantity: row.quantity,
  minStock: row.minStock,
  nextExpiry: row.nextExpiry,
  flags: { ...row.flags },
});

/**
 * Saldo do estoque agora: todos, abaixo do mínimo, vencendo ou sem saldo, ou um insumo só.
 *
 * @example await tool.handle(call) // { items: [{ name: 'Coca 2L', quantity: '3', ... }], total: 1 }
 */
export class GetStockStatusTool implements AssistantTool<
  StockStatusInput,
  StockStatusOutput
> {
  readonly name = 'get_stock_status';

  constructor(private readonly stock: StockReader) {}

  async handle(call: ToolCall<StockStatusInput>): Promise<StockStatusOutput> {
    const { filtro, insumoId } = call.input();
    const rows = (await this.stock.list())
      .filter((row) => insumoId === null || row.supplyId === insumoId)
      .filter(FILTERS[filtro]);
    return {
      items: rows.slice(0, MAX_ITEMS).map(rowView),
      total: rows.length,
      truncated: rows.length > MAX_ITEMS,
    };
  }
}
