import type { CountPlan, LotBalance } from './fefo.js';
import type { StockCountItemInput } from './stock-input.js';
import type { SupplySnapshot } from './stock-status.js';
import type {
  RawStockCountRecord,
  RawStockMovementRecord,
} from './supply-movements.js';

export const STOCK_REPOSITORY = Symbol('STOCK_REPOSITORY');

export interface SupplyMovementsSource {
  supply: {
    id: number;
    name: string;
    countUnit: string;
  };
  movements: RawStockMovementRecord[];
  counts?: RawStockCountRecord[];
}

export interface NewLot {
  supplyId: number;
  /** Já convertida para a unidade de contagem. */
  quantity: string;
  expiresOn: string | null;
  createdById: number;
  /** R$ por unidade de contagem pago nesta entrada; fica no lote (o custo do insumo vem da área Custos). */
  unitCost: string | null;
  /** Item da nota fiscal de compra que deu origem a este lote (opcional). */
  invoiceItemId?: number | null;
  /** Item do gasto sem nota que deu origem a este lote (opcional). */
  expenseItemId?: number | null;
}

export interface LotRecord extends NewLot {
  id: number;
}

/** Calcula o ajuste de um insumo a partir dos lotes lidos dentro da mesma transação. */
export type CountPlanner = (
  lots: LotBalance[],
  countedMilli: number,
) => CountPlan;

export interface StockRepository {
  /** Insumos ativos com `deductOnSale = true`, lotes de saldo positivo e último movimento. */
  listSnapshots(): Promise<SupplySnapshot[]>;
  /** Ids (dentre os pedidos) de insumos que existem e estão ativos. */
  activeSupplyIds(ids: number[]): Promise<number[]>;
  /** Grava a sessão de contagem numa transação (ajustes de lote, movimentos e resultados). */
  saveCounts(
    userId: number,
    items: StockCountItemInput[],
    planner: CountPlanner,
  ): Promise<void>;
  /** Histórico bruto de movimentações do insumo em ordem cronológica; null se inexistente. */
  findSupplyMovements(supplyId: number): Promise<SupplyMovementsSource | null>;
}
