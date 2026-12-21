import type {
  ItemRef,
  PaidLine,
  PeriodLabel,
  SupplyPriceRow,
} from '../contracts/answer-parts.js';
import type {
  AssistantTool,
  BusinessToday,
  ToolCall,
} from '../contracts/assistant-tool.js';
import type { PeriodInput } from '../domain/periods.js';
import { answerPeriodOf } from './answer-period.js';
import {
  notFound,
  pickSupplies,
  type SupplyNotFound,
  type SupplyTarget,
} from './supply-pick.js';
import type {
  FirstSaleReader,
  PriceBoardReader,
  PriceBoardRow,
  SupplyCatalogReader,
} from './tool-reads.js';

/** Sem busca nem id: todos os insumos comprados no período. */
export type SupplyPricesInput = SupplyTarget & { periodo: PeriodInput };

export type SupplyPricesOutput =
  | {
      found: true;
      period: PeriodLabel;
      rows: SupplyPriceRow[];
      total: number;
      truncated: boolean;
      leftOut: ItemRef[];
    }
  | SupplyNotFound;

const MAX_SUPPLIES = 30;

/** Descrição e mercado vêm da nota (SEFAZ): marcados como texto de terceiro, dado e nunca instrução (risco 6). */
const paidLine = (price: PriceBoardRow['last']): PaidLine => ({
  paidPerUnit: price.paidPerUnit,
  issuedAt: price.issuedAt,
  textoDeTerceiro: { produto: price.productName, fornecedor: price.vendorName },
});

const rowView = (row: PriceBoardRow): SupplyPriceRow => ({
  supplyId: row.supplyId,
  supplyName: row.supplyName,
  countUnit: row.countUnit,
  last: paidLine(row.last),
  cheapest: paidLine(row.cheapest),
  spent: row.spent,
  boughtQuantity: row.boughtQuantity,
  averagePerUnit: row.averagePerUnit,
  purchaseCount: row.purchaseCount,
});

/**
 * Preço pago por insumo nas notas do período: o último, o mais barato (com o mercado), o gasto, quanto
 * comprou e o preço médio por unidade; de todos ou dos da busca.
 *
 * @example await tool.handle(call) // { found: true, rows: [{ supplyName: 'Queijo', last: { paidPerUnit: '34.64', ... } }] }
 */
export class GetSupplyPricesTool implements AssistantTool<
  SupplyPricesInput,
  SupplyPricesOutput
> {
  readonly name = 'get_supply_prices';

  constructor(
    private readonly purchases: PriceBoardReader,
    private readonly catalog: SupplyCatalogReader,
    private readonly firstSale: FirstSaleReader,
    private readonly today: BusinessToday,
  ) {}

  async handle(call: ToolCall<SupplyPricesInput>): Promise<SupplyPricesOutput> {
    const { periodo, ...target } = call.input();
    const picked = pickSupplies(target, await this.catalog.supplies());
    if (picked && picked.found.length === 0) return notFound(target, picked);
    const period = await answerPeriodOf(periodo, this.today(), this.firstSale);
    const ids = picked?.found.map((supply) => supply.id);
    const rows = (await this.purchases.priceBoard(period.from, period.to))
      .filter((row) => !ids || ids.includes(row.supplyId))
      .map(rowView);
    return {
      found: true,
      period,
      rows: rows.slice(0, MAX_SUPPLIES),
      total: rows.length,
      truncated: rows.length > MAX_SUPPLIES,
      leftOut: picked?.leftOut ?? [],
    };
  }
}
