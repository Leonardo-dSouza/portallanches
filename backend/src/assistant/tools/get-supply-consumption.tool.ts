import { weekdayOf } from '../../closing/business-date.js';
import type {
  ItemRef,
  PeriodLabel,
  SupplyConsumptionRow,
} from '../contracts/answer-parts.js';
import type {
  AssistantTool,
  BusinessToday,
  ToolCall,
} from '../contracts/assistant-tool.js';
import type { ConsumptionSource } from '../contracts/consumption-source.js';
import type { PeriodInput } from '../domain/periods.js';
import { recipeBookOf } from '../domain/recipe-book.js';
import {
  averageByWeekday,
  dailySupplyConsumption,
  type DailyConsumption,
} from '../domain/supply-consumption.js';
import { weekdayName, type WeekdayName } from '../domain/weekdays.js';
import { answerPeriodOf } from './answer-period.js';
import {
  notFound,
  requireFromCatalog,
  type SupplyNotFound,
  type SupplyTarget,
} from './supply-pick.js';
import {
  toReadableUnits,
  toUnits,
  type FirstSaleReader,
  type SupplyCatalogReader,
  type SupplyItem,
} from './tool-reads.js';

export type SupplyConsumptionInput = SupplyTarget & { periodo?: PeriodInput };

/** `openNights`: noites com expediente no período (as sem expediente ficam fora das médias). */
export type SupplyConsumptionDetail = SupplyConsumptionRow & {
  /** Noite a noite só quando a busca achou um insumo (com vários, a saída ficaria grande demais). */
  perNight: { businessDate: string; weekday: WeekdayName; quantity: number }[];
  averageByWeekday: { weekday: WeekdayName; nights: number; average: number }[];
};

export type SupplyConsumptionOutput =
  | {
      found: true;
      period: PeriodLabel;
      rows: SupplyConsumptionDetail[];
      leftOut: ItemRef[];
    }
  | SupplyNotFound;

const perNightView = (daily: DailyConsumption[]) =>
  daily.map((night) => ({
    businessDate: night.businessDate,
    weekday: weekdayName(weekdayOf(night.businessDate)),
    quantity: toUnits(night.milli),
  }));

const averagesView = (daily: DailyConsumption[], unit: string) =>
  averageByWeekday(daily).map((day) => ({
    weekday: weekdayName(day.weekday),
    nights: day.nights,
    average: toReadableUnits(day.averageMilli, unit),
  }));

function consumptionView(
  supply: SupplyItem,
  daily: DailyConsumption[],
  withNights: boolean,
): SupplyConsumptionDetail {
  return {
    supplyId: supply.id,
    supplyName: supply.name,
    countUnit: supply.countUnit,
    total: toUnits(daily.reduce((sum, night) => sum + night.milli, 0)),
    openNights: daily.length,
    perNight: withNights ? perNightView(daily) : [],
    averageByWeekday: averagesView(daily, supply.countUnit),
  };
}

/**
 * Quanto saiu dos insumos da pergunta por noite (vendas com iFood + consumo interno, pela composição de hoje)
 * e a média por dia da semana; "pão" = uma linha por pão.
 *
 * @example await tool.handle(call) // { found: true, rows: [{ supplyName: 'Pão de hambúrguer', total: 820, ... }] }
 */
export class GetSupplyConsumptionTool implements AssistantTool<
  SupplyConsumptionInput,
  SupplyConsumptionOutput
> {
  readonly name = 'get_supply_consumption';

  constructor(
    private readonly sales: ConsumptionSource,
    private readonly catalog: SupplyCatalogReader,
    private readonly firstSale: FirstSaleReader,
    private readonly today: BusinessToday,
  ) {}

  async handle(
    call: ToolCall<SupplyConsumptionInput>,
  ): Promise<SupplyConsumptionOutput> {
    const { periodo, ...target } = call.input();
    const picked = await requireFromCatalog(target, this.catalog);
    if (picked.found.length === 0) return notFound(target, picked);
    const period = await answerPeriodOf(periodo, this.today(), this.firstSale);
    const history = await this.sales.history(period.from, period.to);
    const recipes = recipeBookOf(history.recipes);
    const single = picked.found.length === 1;
    const rows = picked.found.map((supply) => {
      const { lines, openNights } = history;
      const daily = dailySupplyConsumption(
        lines,
        recipes,
        supply.id,
        openNights,
      );
      return consumptionView(supply, daily, single);
    });
    return { found: true, period, rows, leftOut: picked.leftOut };
  }
}
