// A lista fechada de ferramentas da Etapa 1 (todas só leitura), cada uma com seus schemas e textos.
import { TOOL_TEXTS } from '../constants/tool-descriptions.js';
import type { BusinessToday } from '../contracts/assistant-tool.js';
import type { ConsumptionSource } from '../contracts/consumption-source.js';
import { CalculateTool } from '../tools/calculate.tool.js';
import { ForecastSupplyOrderTool } from '../tools/forecast-supply-order.tool.js';
import { GetExpensesSummaryTool } from '../tools/get-expenses-summary.tool.js';
import { GetFiadoTotalsTool } from '../tools/get-fiado-totals.tool.js';
import {
  costsForModel,
  GetProductCostsTool,
} from '../tools/get-product-costs.tool.js';
import {
  GetProductSalesTool,
  productSalesCard,
  type ProductRecords,
} from '../tools/get-product-sales.tool.js';
import { GetSalesBreakdownTool } from '../tools/get-sales-breakdown.tool.js';
import { GetSalesByWeekdayTool } from '../tools/get-sales-by-weekday.tool.js';
import {
  GetSalesByMonthTool,
  salesByMonthCard,
} from '../tools/get-sales-by-month.tool.js';
import { GetSalesSummaryTool } from '../tools/get-sales-summary.tool.js';
import { GetStockStatusTool } from '../tools/get-stock-status.tool.js';
import { GetSupplyConsumptionTool } from '../tools/get-supply-consumption.tool.js';
import { GetSupplyPricesTool } from '../tools/get-supply-prices.tool.js';
import { GetTopProductsTool } from '../tools/get-top-products.tool.js';
import {
  breakdownCard,
  costsCard,
  expensesCard,
  rankingCard,
  summaryCard,
  weekdayCard,
} from '../tools/report-cards.js';
import {
  consumptionCard,
  forecastCard,
  pricesCard,
  stockCard,
} from '../tools/supply-cards.js';
import type {
  AnalyticsReader,
  OpenFiadoReader,
  PeriodTotalsReader,
  PriceHistoryReader,
  ProductCostsReader,
  StockReader,
  SupplyCatalogReader,
} from '../tools/tool-reads.js';
import { AssistantToolkit } from './assistant-toolkit.js';
import { bindTool, type BoundTool, type ToolBinding } from './bound-tool.js';
import * as calc from './schemas/calc-schemas.js';
import * as money from './schemas/money-schemas.js';
import * as product from './schemas/product-schemas.js';
import * as sales from './schemas/sales-schemas.js';
import * as supply from './schemas/supply-schemas.js';

export type ToolDependencies = {
  analytics: AnalyticsReader<
    | 'elapsedTo'
    | 'totals'
    | 'previous'
    | 'changes'
    | 'byWeekday'
    | 'topProducts'
    | 'byCategory'
    | 'topNeighborhoods'
    | 'daily'
    | 'expenses'
  >;
  reports: PeriodTotalsReader<
    | 'ifood'
    | 'byPaymentMethod'
    | 'withoutPaymentMethod'
    | 'motoboy'
    | 'discounts'
  >;
  costs: ProductCostsReader;
  stock: StockReader;
  purchases: PriceHistoryReader;
  fiado: OpenFiadoReader;
  consumption: ConsumptionSource;
  products: ProductRecords;
  supplies: SupplyCatalogReader;
  today: BusinessToday;
};

/** Descrição e rótulo vêm de `constants/` pelo nome da ferramenta. */
function bound<Input, Output>(
  binding: Omit<ToolBinding<Input, Output>, 'description' | 'label'>,
): BoundTool {
  const texts = TOOL_TEXTS[binding.tool.name];
  if (!texts) {
    throw new Error(
      `Ferramenta "${binding.tool.name}" sem texto: esperado uma entrada em constants/tool-descriptions.ts`,
    );
  }
  return bindTool({ ...binding, ...texts });
}

type ToolFactory = (deps: ToolDependencies) => BoundTool;

const salesSummary: ToolFactory = (deps) =>
  bound({
    tool: new GetSalesSummaryTool(
      deps.analytics,
      deps.reports,
      deps.products,
      deps.today,
    ),
    input: sales.periodInputSchema,
    output: sales.salesSummaryOutput,
    card: (output) => summaryCard(output, deps.today()),
  });

const salesByWeekday: ToolFactory = (deps) =>
  bound({
    tool: new GetSalesByWeekdayTool(deps.analytics, deps.products, deps.today),
    input: sales.periodInputSchema,
    output: sales.salesByWeekdayOutput,
    card: (output) => weekdayCard(output, deps.today()),
  });

const topProducts: ToolFactory = (deps) =>
  bound({
    tool: new GetTopProductsTool(deps.analytics, deps.products, deps.today),
    input: sales.topProductsInput,
    output: sales.topProductsOutput,
    card: (output, input) => rankingCard(output, input, deps.today()),
  });

const salesBreakdown: ToolFactory = (deps) =>
  bound({
    tool: new GetSalesBreakdownTool(deps.analytics, deps.products, deps.today),
    input: sales.salesBreakdownInput,
    output: sales.salesBreakdownOutput,
    card: (output) => breakdownCard(output, deps.today()),
  });

const productSalesTool: ToolFactory = (deps) =>
  bound({
    tool: new GetProductSalesTool(deps.analytics, deps.products, deps.today),
    input: product.productSalesInput,
    output: product.productSalesOutput,
    card: (output, input) => productSalesCard(output, input, deps.today()),
  });

const salesByMonth: ToolFactory = (deps) =>
  bound({
    tool: new GetSalesByMonthTool(
      deps.analytics,
      deps.reports,
      deps.products,
      deps.today,
    ),
    input: sales.salesByMonthInput,
    output: sales.salesByMonthOutput,
    card: async (output) =>
      salesByMonthCard(
        output,
        deps.today(),
        await deps.products.firstSaleDate(),
      ),
  });

const expensesSummary: ToolFactory = (deps) =>
  bound({
    tool: new GetExpensesSummaryTool(
      deps.analytics,
      deps.reports,
      deps.products,
      deps.today,
    ),
    input: sales.periodInputSchema,
    output: sales.expensesSummaryOutput,
    card: (output) => expensesCard(output, deps.today()),
  });

const supplyConsumption: ToolFactory = (deps) =>
  bound({
    tool: new GetSupplyConsumptionTool(
      deps.consumption,
      deps.supplies,
      deps.products,
      deps.today,
    ),
    input: supply.supplyConsumptionInput,
    output: supply.supplyConsumptionOutput,
    card: (output, input) => consumptionCard(output, input, deps.today()),
  });

const forecastOrder: ToolFactory = (deps) =>
  bound({
    tool: new ForecastSupplyOrderTool(
      deps.consumption,
      deps.supplies,
      deps.stock,
      deps.today,
    ),
    input: supply.forecastOrderInput,
    output: supply.forecastOrderOutput,
    card: forecastCard,
  });

const stockStatus: ToolFactory = (deps) =>
  bound({
    tool: new GetStockStatusTool(deps.stock, deps.supplies),
    input: supply.stockStatusInput,
    output: supply.stockStatusOutput,
    card: stockCard,
  });

const supplyPrices: ToolFactory = (deps) =>
  bound({
    tool: new GetSupplyPricesTool(
      deps.purchases,
      deps.supplies,
      deps.products,
      deps.today,
    ),
    input: supply.supplyPricesInput,
    output: supply.supplyPricesOutput,
    card: (output, input) => pricesCard(output, input, deps.today()),
  });

const productCosts: ToolFactory = (deps) =>
  bound({
    tool: new GetProductCostsTool(deps.costs, deps.products),
    input: money.productCostsInput,
    output: money.productCostsOutput,
    forModel: costsForModel,
    card: costsCard,
  });

const fiadoTotals: ToolFactory = (deps) =>
  bound({
    tool: new GetFiadoTotalsTool(deps.fiado),
    input: money.fiadoTotalsInput,
    output: money.fiadoTotalsOutput,
  });

const calculation: ToolFactory = () =>
  bound({
    tool: new CalculateTool(),
    input: calc.calcInput,
    output: calc.calcOutput,
  });

const FACTORIES: readonly ToolFactory[] = [
  salesSummary,
  salesByWeekday,
  salesBreakdown,
  topProducts,
  productSalesTool,
  salesByMonth,
  supplyConsumption,
  forecastOrder,
  stockStatus,
  productCosts,
  supplyPrices,
  expensesSummary,
  fiadoTotals,
  calculation,
];

/**
 * Monta o toolkit com as ferramentas de leitura e a de contas.
 *
 * @example buildAssistantToolkit(deps).definitions().length // 14
 */
export function buildAssistantToolkit(
  deps: ToolDependencies,
): AssistantToolkit {
  return new AssistantToolkit(FACTORIES.map((factory) => factory(deps)));
}
