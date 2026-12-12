// "Quanto pedir" (decisão do dono de 10/12): média das últimas 4 semanas do mesmo dia da semana, mais 10%,
// menos o saldo de agora, arredondado para cima. Devolve a conta inteira para o cartão mostrar.
import { shiftBusinessDate, weekdayOf } from '../../closing/business-date.js';
import type { DailyConsumption } from './supply-consumption.js';

export const FORECAST_WEEKS = 4;
export const FORECAST_MARGIN_PERCENT = 10;

export type ForecastInput = {
  /** Noite de hoje: fica fora da média (pode estar em andamento). */
  today: string;
  targetDates: readonly string[];
  /** Consumo das noites abertas (`dailySupplyConsumption`). */
  history: readonly DailyConsumption[];
  /** Saldo do sistema agora, em milésimos (pode vir negativo se vendeu além do saldo). */
  balanceMilli: number;
};

export type ForecastDay = {
  businessDate: string;
  weekday: number;
  /** As noites abertas do mesmo dia nas 4 semanas antes de hoje. */
  samples: DailyConsumption[];
  /** Nulo = nenhuma noite aberta desse dia nas 4 semanas: fica fora da soma. */
  averageMilli: number | null;
};

export type SupplyOrderForecast = {
  days: ForecastDay[];
  expectedMilli: number;
  marginPercent: number;
  withMarginMilli: number;
  balanceMilli: number;
  /** Unidades inteiras de contagem a pedir (0 quando o saldo cobre). */
  toOrderUnits: number;
};

function forecastDay(businessDate: string, input: ForecastInput): ForecastDay {
  const weekday = weekdayOf(businessDate);
  const since = shiftBusinessDate(input.today, -7 * FORECAST_WEEKS);
  const samples = input.history
    .filter((night) => night.businessDate >= since)
    .filter((night) => night.businessDate < input.today)
    .filter((night) => weekdayOf(night.businessDate) === weekday)
    .sort((a, b) => a.businessDate.localeCompare(b.businessDate));
  const total = samples.reduce((sum, night) => sum + night.milli, 0);
  const averageMilli = samples.length
    ? Math.round(total / samples.length)
    : null;
  return { businessDate, weekday, samples, averageMilli };
}

/**
 * Previsão do pedido de um insumo para as noites pedidas. Conta em inteiros (milésimos) para o
 * "+10%" não errar por ponto flutuante; saldo negativo conta como zero na conta.
 *
 * @example forecastSupplyOrder({ today, targetDates, history, balanceMilli: 20000 }).toOrderUnits // 139
 */
export function forecastSupplyOrder(input: ForecastInput): SupplyOrderForecast {
  const days = input.targetDates.map((date) => forecastDay(date, input));
  const expectedMilli = days.reduce(
    (sum, day) => sum + (day.averageMilli ?? 0),
    0,
  );
  const withMarginMilli = Math.ceil(
    (expectedMilli * (100 + FORECAST_MARGIN_PERCENT)) / 100,
  );
  const missingMilli = withMarginMilli - Math.max(0, input.balanceMilli);
  return {
    days,
    expectedMilli,
    marginPercent: FORECAST_MARGIN_PERCENT,
    withMarginMilli,
    balanceMilli: input.balanceMilli,
    toOrderUnits: Math.max(0, Math.ceil(missingMilli / 1000)),
  };
}
