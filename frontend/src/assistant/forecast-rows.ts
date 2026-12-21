import type {
  ForecastDay,
  SupplyForecast,
  Weekday,
} from '../api/assistant-types';
import { formatDayMonth } from '../history/date-keys';

export interface ForecastRow {
  label: string;
  value: string;
}

const WEEKDAY_LABEL: Record<Weekday, string> = {
  domingo: 'Domingo',
  segunda: 'Segunda',
  terca: 'Terça',
  quarta: 'Quarta',
  quinta: 'Quinta',
  sexta: 'Sexta',
  sabado: 'Sábado',
};

/**
 * Dia da semana da API (sem acento) como se escreve.
 *
 * @example weekdayLabel('terca') // 'Terça'
 */
export function weekdayLabel(weekday: string): string {
  return weekday in WEEKDAY_LABEL ? WEEKDAY_LABEL[weekday as Weekday] : weekday;
}

/**
 * Quantidade de insumo no padrão brasileiro, até 2 casas.
 *
 * @example formatCount(2.5) // '2,5'
 */
export function formatCount(value: number): string {
  return value.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
}

const weeksOf = (nights: number): string =>
  nights === 1 ? '1 semana' : `${nights} semanas`;

/** O valor fica curto (cabe ao lado no celular); quantas semanas entraram vai no rótulo. */
function dayRow(day: ForecastDay, unit: string): ForecastRow {
  const date = `${WEEKDAY_LABEL[day.weekday]} ${formatDayMonth(day.businessDate)}`;
  if (day.average === null) return { label: date, value: 'sem histórico' };
  const label = `${date}, média de ${weeksOf(day.samples.length)}`;
  return { label, value: `${formatCount(day.average)} ${unit}` };
}

/**
 * A conta do "quanto pedir", linha a linha: cada dia, o esperado, a folga e o saldo descontado.
 *
 * @example forecastRows(forecast).at(-1) // { label: 'Saldo no estoque', value: '− 4 un' }
 */
export function forecastRows(forecast: SupplyForecast): ForecastRow[] {
  const unit = forecast.countUnit;
  const balance = forecast.balanceKnown
    ? `− ${formatCount(Math.max(forecast.balance, 0))} ${unit}`
    : 'sem controle de estoque (conta com 0)';
  return [
    ...forecast.days.map((day) => dayRow(day, unit)),
    { label: 'Esperado', value: `${formatCount(forecast.expected)} ${unit}` },
    {
      label: `Folga de ${formatCount(forecast.marginPercent)}%`,
      value: `${formatCount(forecast.withMargin)} ${unit}`,
    },
    { label: 'Saldo no estoque', value: balance },
  ];
}
