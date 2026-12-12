import type {
  AssistantTool,
  BusinessToday,
  ToolCall,
} from '../contracts/assistant-tool.js';
import type { ConsumptionSource } from '../contracts/consumption-source.js';
import {
  resolvePeriod,
  type DateRange,
  type PeriodInput,
} from '../domain/periods.js';
import { recipeBookOf } from '../domain/recipe-book.js';
import {
  averageByWeekday,
  dailySupplyConsumption,
  type DailyConsumption,
} from '../domain/supply-consumption.js';
import { weekdayName, type WeekdayName } from '../domain/weekdays.js';
import {
  requireSupply,
  toUnits,
  type MenuReader,
  type SupplyName,
} from './tool-reads.js';
import { weekdayOf } from '../../closing/business-date.js';

export type SupplyConsumptionInput = { insumoId: number; periodo: PeriodInput };

export type SupplyConsumptionOutput = {
  supplyId: number;
  supplyName: string;
  countUnit: string;
  from: string;
  to: string;
  /** Noites com expediente no período (as sem expediente ficam fora das médias). */
  openNights: number;
  total: number;
  perNight: { businessDate: string; weekday: WeekdayName; quantity: number }[];
  averageByWeekday: { weekday: WeekdayName; nights: number; average: number }[];
};

const perNightView = (daily: DailyConsumption[]) =>
  daily.map((night) => ({
    businessDate: night.businessDate,
    weekday: weekdayName(weekdayOf(night.businessDate)),
    quantity: toUnits(night.milli),
  }));

const averagesView = (daily: DailyConsumption[]) =>
  averageByWeekday(daily).map((day) => ({
    weekday: weekdayName(day.weekday),
    nights: day.nights,
    average: toUnits(day.averageMilli),
  }));

function consumptionView(
  supply: SupplyName,
  range: DateRange,
  daily: DailyConsumption[],
): SupplyConsumptionOutput {
  return {
    supplyId: supply.id,
    supplyName: supply.name,
    countUnit: supply.countUnit,
    from: range.from,
    to: range.to,
    openNights: daily.length,
    total: toUnits(daily.reduce((sum, night) => sum + night.milli, 0)),
    perNight: perNightView(daily),
    averageByWeekday: averagesView(daily),
  };
}

/**
 * Quanto saiu de um insumo por noite (vendas com iFood + consumo interno, pela composição de hoje) e a média
 * por dia da semana.
 *
 * @example await tool.handle(call) // { supplyName: 'Pão', total: 820, averageByWeekday: [...] }
 */
export class GetSupplyConsumptionTool implements AssistantTool<
  SupplyConsumptionInput,
  SupplyConsumptionOutput
> {
  readonly name = 'get_supply_consumption';

  constructor(
    private readonly sales: ConsumptionSource,
    private readonly menu: MenuReader,
    private readonly today: BusinessToday,
  ) {}

  async handle(
    call: ToolCall<SupplyConsumptionInput>,
  ): Promise<SupplyConsumptionOutput> {
    const { insumoId, periodo } = call.input();
    const range = resolvePeriod(periodo, this.today());
    const { snapshot } = await this.menu.sheet();
    const supply = requireSupply(snapshot.supplies, insumoId);
    const history = await this.sales.history(range.from, range.to);
    const recipes = recipeBookOf(snapshot.products);
    const daily = dailySupplyConsumption(
      history.lines,
      recipes,
      supply.id,
      history.openNights,
    );
    return consumptionView(supply, range, daily);
  }
}
