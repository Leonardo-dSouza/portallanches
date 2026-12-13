import type {
  AssistantTool,
  BusinessToday,
  ToolCall,
} from '../contracts/assistant-tool.js';
import { resolvePeriod, type PeriodInput } from '../domain/periods.js';
import type { PriceBoardReader, PriceBoardRow } from './tool-reads.js';

export type SupplyPricesInput = {
  insumoId: number | null;
  periodo: PeriodInput;
};

type PaidPrice = PriceBoardRow['last'];

export type SupplyPricesOutput = {
  from: string;
  to: string;
  supplies: PriceBoardRow[];
  total: number;
  truncated: boolean;
};

const MAX_SUPPLIES = 30;

const priceView = (price: PaidPrice): PaidPrice => ({
  productName: price.productName,
  vendorName: price.vendorName,
  paidPerUnit: price.paidPerUnit,
  issuedAt: price.issuedAt,
});

const rowView = (row: PriceBoardRow): PriceBoardRow => ({
  supplyId: row.supplyId,
  supplyName: row.supplyName,
  countUnit: row.countUnit,
  last: priceView(row.last),
  cheapest: priceView(row.cheapest),
  spent: row.spent,
  boughtQuantity: row.boughtQuantity,
  averagePerUnit: row.averagePerUnit,
  purchaseCount: row.purchaseCount,
});

/**
 * Preço pago por insumo nas notas do período: o último, o mais barato (com o mercado), o gasto, quanto
 * comprou e o preço médio por unidade.
 *
 * @example await tool.handle(call) // { supplies: [{ supplyName: 'Queijo', last: { paidPerUnit: '34.64', ... } }] }
 */
export class GetSupplyPricesTool implements AssistantTool<
  SupplyPricesInput,
  SupplyPricesOutput
> {
  readonly name = 'get_supply_prices';

  constructor(
    private readonly purchases: PriceBoardReader,
    private readonly today: BusinessToday,
  ) {}

  async handle(call: ToolCall<SupplyPricesInput>): Promise<SupplyPricesOutput> {
    const { insumoId, periodo } = call.input();
    const { from, to } = resolvePeriod(periodo, this.today());
    const rows = (await this.purchases.priceBoard(from, to)).filter(
      (row) => insumoId === null || row.supplyId === insumoId,
    );
    return {
      from,
      to,
      supplies: rows.slice(0, MAX_SUPPLIES).map(rowView),
      total: rows.length,
      truncated: rows.length > MAX_SUPPLIES,
    };
  }
}
