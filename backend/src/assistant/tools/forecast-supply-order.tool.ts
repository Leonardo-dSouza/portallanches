import { shiftBusinessDate } from '../../closing/business-date.js';
import { toMilli } from '../../common/quantity.js';
import type { ItemRef, SupplyForecastRow } from '../contracts/answer-parts.js';
import type {
  AssistantTool,
  BusinessToday,
  ToolCall,
} from '../contracts/assistant-tool.js';
import type {
  ConsumptionHistory,
  ConsumptionSource,
} from '../contracts/consumption-source.js';
import {
  FORECAST_WEEKS,
  forecastSupplyOrder,
  type SupplyOrderForecast,
} from '../domain/order-forecast.js';
import { recipeBookOf } from '../domain/recipe-book.js';
import {
  dailySupplyConsumption,
  type RecipeBook,
} from '../domain/supply-consumption.js';
import {
  nextDateOf,
  weekdayName,
  type WeekdayName,
} from '../domain/weekdays.js';
import {
  notFound,
  requireFromCatalog,
  type SupplyNotFound,
  type SupplyTarget,
} from './supply-pick.js';
import {
  toReadableUnits,
  toUnits,
  type StockReader,
  type StockRow,
  type SupplyCatalogReader,
  type SupplyItem,
} from './tool-reads.js';

export type ForecastOrderInput = SupplyTarget & { dias: WeekdayName[] };

/**
 * Uma linha por insumo achado. Em cada dia, `average` nulo = nenhuma noite aberta desse dia nas 4 semanas;
 * `balanceKnown` falso = insumo sem controle de estoque (a conta usou saldo 0).
 */
export type ForecastOrderOutput =
  | { found: true; rows: SupplyForecastRow[]; leftOut: ItemRef[] }
  | SupplyNotFound;

function daysView(
  forecast: SupplyOrderForecast,
  unit: string,
): SupplyForecastRow['days'] {
  return forecast.days.map((day) => ({
    businessDate: day.businessDate,
    weekday: weekdayName(day.weekday),
    samples: day.samples.map((night) => ({
      businessDate: night.businessDate,
      quantity: toUnits(night.milli),
    })),
    average:
      day.averageMilli === null
        ? null
        : toReadableUnits(day.averageMilli, unit),
  }));
}

function forecastView(
  supply: SupplyItem,
  forecast: SupplyOrderForecast,
  balanceKnown: boolean,
): SupplyForecastRow {
  return {
    supplyId: supply.id,
    supplyName: supply.name,
    countUnit: supply.countUnit,
    days: daysView(forecast, supply.countUnit),
    expected: toReadableUnits(forecast.expectedMilli, supply.countUnit),
    marginPercent: forecast.marginPercent,
    withMargin: toReadableUnits(forecast.withMarginMilli, supply.countUnit),
    balance: toUnits(forecast.balanceMilli),
    balanceKnown,
    toOrder: forecast.toOrderUnits,
  };
}

/** Datas dos dias pedidos (hoje incluso), sem repetir e em ordem. */
const targetDatesOf = (days: readonly WeekdayName[], today: string): string[] =>
  [...new Set(days.map((day) => nextDateOf(day, today)))].sort();

/** Saldo do estoque; insumo sem controle de estoque conta 0 e a resposta avisa. */
function balanceOf(
  stock: readonly StockRow[],
  supplyId: number,
): { milli: number; known: boolean } {
  const row = stock.find((item) => item.supplyId === supplyId);
  return row
    ? { milli: toMilli(row.quantity), known: true }
    : { milli: 0, known: false };
}

type ForecastBasis = {
  today: string;
  targetDates: string[];
  history: ConsumptionHistory;
  recipes: RecipeBook;
  stock: StockRow[];
};

function forecastRow(supply: SupplyItem, basis: ForecastBasis) {
  const { history } = basis;
  const nights = dailySupplyConsumption(
    history.lines,
    basis.recipes,
    supply.id,
    history.openNights,
  );
  const balance = balanceOf(basis.stock, supply.id);
  const forecast = forecastSupplyOrder({
    today: basis.today,
    targetDates: basis.targetDates,
    history: nights,
    balanceMilli: balance.milli,
  });
  return forecastView(supply, forecast, balance.known);
}

/**
 * "Quanto pedir" dos insumos da pergunta ("pão" = os 5 pães) para os próximos dias pedidos: média das 4 semanas
 * do mesmo dia + 10% − saldo, a conta de cada um igual à de um insumo só. Vira o cartão com a conta na aba.
 *
 * @example await tool.handle(call) // { found: true, rows: [{ supplyName: 'Pão de hambúrguer', toOrder: 139, days: [...] }] }
 */
export class ForecastSupplyOrderTool implements AssistantTool<
  ForecastOrderInput,
  ForecastOrderOutput
> {
  readonly name = 'forecast_supply_order';

  constructor(
    private readonly sales: ConsumptionSource,
    private readonly catalog: SupplyCatalogReader,
    private readonly stock: StockReader,
    private readonly today: BusinessToday,
  ) {}

  async handle(
    call: ToolCall<ForecastOrderInput>,
  ): Promise<ForecastOrderOutput> {
    const { dias, ...target } = call.input();
    const picked = await requireFromCatalog(target, this.catalog);
    if (picked.found.length === 0) return notFound(target, picked);
    const basis = await this.basisFor(dias);
    const rows = picked.found.map((supply) => forecastRow(supply, basis));
    return { found: true, rows, leftOut: picked.leftOut };
  }

  /** Um histórico só (4 semanas antes de hoje) e um saldo só para todos os insumos achados. */
  private async basisFor(dias: readonly WeekdayName[]): Promise<ForecastBasis> {
    const today = this.today();
    const since = shiftBusinessDate(today, -7 * FORECAST_WEEKS);
    const until = shiftBusinessDate(today, -1);
    const [history, stock] = await Promise.all([
      this.sales.history(since, until),
      this.stock.list(),
    ]);
    const recipes = recipeBookOf(history.recipes);
    const targetDates = targetDatesOf(dias, today);
    return { today, targetDates, history, recipes, stock };
  }
}
