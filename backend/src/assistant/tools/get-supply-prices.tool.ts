import { toBusinessDate } from '../../closing/business-date.js';
import type {
  ItemRef,
  PaidLine,
  PeriodLabel,
  PurchaseEntry,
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
  pickFromCatalog,
  type SupplyNotFound,
  type SupplyTarget,
} from './supply-pick.js';
import type {
  FirstSaleReader,
  PriceHistoryReader,
  PriceHistoryRow,
  SupplyCatalogReader,
  SupplyItem,
} from './tool-reads.js';

/**
 * Sem busca nem id: todos os insumos comprados no período. Com `ultimasCompras`, as N compras mais novas de cada
 * insumo da busca; sem período junto, desde o início (a última compra pode ser de antes das 4 semanas).
 */
export type SupplyPricesInput = SupplyTarget & {
  periodo?: PeriodInput;
  ultimasCompras?: number;
};

export type PricedSupply = SupplyPriceRow & {
  lowest: PaidLine;
  /** Só com `ultimasCompras`. */
  purchases?: PurchaseEntry[];
};

export type SupplyPricesOutput =
  | {
      found: true;
      period: PeriodLabel;
      rows: PricedSupply[];
      total: number;
      truncated: boolean;
      leftOut: ItemRef[];
      /** Existem no cadastro, mas não têm compra no período; vazio quando a pergunta é sobre todos. */
      withoutPurchases: string[];
    }
  | SupplyNotFound;

const MAX_SUPPLIES = 30;
const SINCE_START: PeriodInput = { preset: 'desde_o_inicio' };

/** Descrição e mercado vêm da nota (SEFAZ): marcados como texto de terceiro, dado e nunca instrução (risco 6). */
const paidLine = (price: PriceHistoryRow['last']): PaidLine => ({
  paidPerUnit: price.paidPerUnit,
  // A nota guarda o instante em UTC: um gasto das 22h cairia no dia seguinte.
  issuedAt: toBusinessDate(new Date(price.issuedAt)),
  textoDeTerceiro: { produto: price.productName, fornecedor: price.vendorName },
});

/** Linhas das `count` compras mais novas; duas linhas da mesma nota são uma compra e saem as duas. */
function latestPurchases(
  lines: PriceHistoryRow['lines'],
  count: number,
): PurchaseEntry[] {
  const keys = [...new Set(lines.map((line) => line.purchaseKey))];
  const latest = keys.slice(0, count);
  return lines
    .filter((line) => latest.includes(line.purchaseKey))
    .map((line) => ({ ...paidLine(line), quantity: line.quantity }));
}

const rowView = (row: PriceHistoryRow, count?: number): PricedSupply => ({
  supplyId: row.supplyId,
  supplyName: row.supplyName,
  countUnit: row.countUnit,
  last: paidLine(row.last),
  cheapest: paidLine(row.cheapest),
  lowest: paidLine(row.lowest),
  spent: row.spent,
  boughtQuantity: row.boughtQuantity,
  averagePerUnit: row.averagePerUnit,
  purchaseCount: row.purchaseCount,
  ...(count ? { purchases: latestPurchases(row.lines, count) } : {}),
});

const namesWithout = (
  supplies: readonly SupplyItem[],
  rows: readonly PricedSupply[],
): string[] =>
  supplies
    .filter((supply) => !rows.some((row) => row.supplyId === supply.id))
    .map((supply) => supply.name);

/**
 * Preço pago por insumo nas compras do período: o último, o mais barato hoje, o menor já pago (com o mercado), o
 * gasto, quanto comprou e o preço médio por unidade; de todos ou dos da busca, com as últimas compras se pedidas.
 *
 * @example await tool.handle(call) // { found: true, rows: [{ supplyName: 'Queijo', last: { paidPerUnit: '34.64', ... } }] }
 */
export class GetSupplyPricesTool implements AssistantTool<
  SupplyPricesInput,
  SupplyPricesOutput
> {
  readonly name = 'get_supply_prices';

  constructor(
    private readonly purchases: PriceHistoryReader,
    private readonly catalog: SupplyCatalogReader,
    private readonly firstSale: FirstSaleReader,
    private readonly today: BusinessToday,
  ) {}

  async handle(call: ToolCall<SupplyPricesInput>): Promise<SupplyPricesOutput> {
    const { periodo, ultimasCompras, ...target } = call.input();
    const picked = await pickFromCatalog(target, this.catalog);
    if (picked && picked.found.length === 0) return notFound(target, picked);
    const asked = periodo ?? (ultimasCompras ? SINCE_START : undefined);
    const period = await answerPeriodOf(asked, this.today(), this.firstSale);
    const ids = picked?.found.map((supply) => supply.id);
    const rows = (await this.purchases.priceHistory(period.from, period.to))
      .filter((row) => !ids || ids.includes(row.supplyId))
      .map((row) => rowView(row, ultimasCompras));
    return {
      found: true,
      period,
      rows: rows.slice(0, MAX_SUPPLIES),
      total: rows.length,
      truncated: rows.length > MAX_SUPPLIES,
      leftOut: picked?.leftOut ?? [],
      withoutPurchases: namesWithout(picked?.found ?? [], rows),
    };
  }
}
