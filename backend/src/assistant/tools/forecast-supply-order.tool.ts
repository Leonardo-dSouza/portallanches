import { shiftBusinessDate } from '../../closing/business-date.js';
import { toMilli } from '../../common/quantity.js';
import type {
  AssistantTool,
  BusinessToday,
  ToolCall,
} from '../contracts/assistant-tool.js';
import type { ConsumptionSource } from '../contracts/consumption-source.js';
import {
  FORECAST_WEEKS,
  forecastSupplyOrder,
  type SupplyOrderForecast,
} from '../domain/order-forecast.js';
import { recipeBookOf, type MenuRecipe } from '../domain/recipe-book.js';
import {
  dailySupplyConsumption,
  type DailyConsumption,
} from '../domain/supply-consumption.js';
import {
  nextDateOf,
  weekdayName,
  type WeekdayName,
} from '../domain/weekdays.js';
import {
  requireSupply,
  toUnits,
  type MenuReader,
  type StockReader,
  type SupplyName,
} from './tool-reads.js';

export type ForecastOrderInput = { insumoId: number; dias: WeekdayName[] };

export type ForecastOrderOutput = {
  supplyId: number;
  supplyName: string;
  countUnit: string;
  days: {
    businessDate: string;
    weekday: WeekdayName;
    samples: { businessDate: string; quantity: number }[];
    /** Nulo: nenhuma noite aberta desse dia nas 4 semanas. */
    average: number | null;
  }[];
  expected: number;
  marginPercent: number;
  withMargin: number;
  balance: number;
  /** Falso: o insumo não tem controle de estoque; a conta usou saldo 0. */
  balanceKnown: boolean;
  toOrder: number;
};

function daysView(forecast: SupplyOrderForecast): ForecastOrderOutput['days'] {
  return forecast.days.map((day) => ({
    businessDate: day.businessDate,
    weekday: weekdayName(day.weekday),
    samples: day.samples.map((night) => ({
      businessDate: night.businessDate,
      quantity: toUnits(night.milli),
    })),
    average: day.averageMilli === null ? null : toUnits(day.averageMilli),
  }));
}

function forecastView(
  supply: SupplyName,
  forecast: SupplyOrderForecast,
  balanceKnown: boolean,
): ForecastOrderOutput {
  return {
    supplyId: supply.id,
    supplyName: supply.name,
    countUnit: supply.countUnit,
    days: daysView(forecast),
    expected: toUnits(forecast.expectedMilli),
    marginPercent: forecast.marginPercent,
    withMargin: toUnits(forecast.withMarginMilli),
    balance: toUnits(forecast.balanceMilli),
    balanceKnown,
    toOrder: forecast.toOrderUnits,
  };
}

/** Datas dos dias pedidos (hoje incluso), sem repetir e em ordem. */
const targetDatesOf = (days: readonly WeekdayName[], today: string): string[] =>
  [...new Set(days.map((day) => nextDateOf(day, today)))].sort();

/**
 * "Quanto pedir" de um insumo para os próximos dias pedidos: média das 4 semanas do mesmo dia + 10% − saldo.
 * O resultado vira o cartão com a conta na aba.
 *
 * @example await tool.handle(call) // { supplyName: 'Pão', toOrder: 139, days: [...] }
 */
export class ForecastSupplyOrderTool implements AssistantTool<
  ForecastOrderInput,
  ForecastOrderOutput
> {
  readonly name = 'forecast_supply_order';

  constructor(
    private readonly sales: ConsumptionSource,
    private readonly menu: MenuReader,
    private readonly stock: StockReader,
    private readonly today: BusinessToday,
  ) {}

  async handle(
    call: ToolCall<ForecastOrderInput>,
  ): Promise<ForecastOrderOutput> {
    const { insumoId, dias } = call.input();
    const today = this.today();
    const { snapshot } = await this.menu.sheet();
    const supply = requireSupply(snapshot.supplies, insumoId);
    const history = await this.nightsBefore(today, supply.id, snapshot);
    const balance = await this.balanceOf(supply.id);
    const forecast = forecastSupplyOrder({
      today,
      targetDates: targetDatesOf(dias, today),
      history,
      balanceMilli: balance.milli,
    });
    return forecastView(supply, forecast, balance.known);
  }

  /** Saldo do estoque; insumo sem controle de estoque conta 0 e a resposta avisa. */
  private async balanceOf(
    supplyId: number,
  ): Promise<{ milli: number; known: boolean }> {
    const rows = await this.stock.list();
    const row = rows.find((item) => item.supplyId === supplyId);
    return row
      ? { milli: toMilli(row.quantity), known: true }
      : { milli: 0, known: false };
  }

  /** Consumo das noites abertas nas 4 semanas antes de hoje. */
  private async nightsBefore(
    today: string,
    supplyId: number,
    menu: { products: readonly MenuRecipe[] },
  ): Promise<DailyConsumption[]> {
    const since = shiftBusinessDate(today, -7 * FORECAST_WEEKS);
    const until = shiftBusinessDate(today, -1);
    const history = await this.sales.history(since, until);
    const recipes = recipeBookOf(menu.products);
    return dailySupplyConsumption(
      history.lines,
      recipes,
      supplyId,
      history.openNights,
    );
  }
}
