// Períodos prontos (escolha aprovada em 11/12): o modelo escolhe "este_mes" ou um intervalo, e o backend
// resolve as datas. O modelo não faz conta de data.
import { shiftBusinessDate, weekdayOf } from '../../closing/business-date.js';
import { ToolInputError } from '../contracts/tool-input-error.js';

export const PERIOD_PRESETS = [
  'hoje',
  'ontem',
  'ultimos_7_dias',
  // Semana de segunda a domingo (12/12: "quanto vendi essa semana" virava os últimos 7 dias).
  'esta_semana',
  'semana_passada',
  'ultimas_4_semanas',
  'este_mes',
  'mes_passado',
] as const;

export type PeriodPreset = (typeof PERIOD_PRESETS)[number];
export type PeriodInput =
  { preset: PeriodPreset } | { de: string; ate: string };
export type DateRange = { from: string; to: string };

const MAX_RANGE_DAYS = 366;

const firstOfMonth = (date: string): string => `${date.slice(0, 7)}-01`;

const single = (date: string): DateRange => ({ from: date, to: date });

/** Segunda-feira da semana da data (`getUTCDay`: 0 = domingo, que fecha a semana). */
function mondayOf(date: string): string {
  return shiftBusinessDate(date, -((weekdayOf(date) + 6) % 7));
}

function lastWeek(today: string): DateRange {
  const from = shiftBusinessDate(mondayOf(today), -7);
  return { from, to: shiftBusinessDate(from, 6) };
}

function lastMonth(today: string): DateRange {
  const to = shiftBusinessDate(firstOfMonth(today), -1);
  return { from: firstOfMonth(to), to };
}

const PRESETS: Record<PeriodPreset, (today: string) => DateRange> = {
  hoje: single,
  ontem: (today) => single(shiftBusinessDate(today, -1)),
  ultimos_7_dias: (today) => ({
    from: shiftBusinessDate(today, -6),
    to: today,
  }),
  esta_semana: (today) => ({ from: mondayOf(today), to: today }),
  semana_passada: lastWeek,
  ultimas_4_semanas: (today) => ({
    from: shiftBusinessDate(today, -27),
    to: today,
  }),
  este_mes: (today) => ({ from: firstOfMonth(today), to: today }),
  mes_passado: lastMonth,
};

function checkedRange(from: string, to: string): DateRange {
  if (from > to || shiftBusinessDate(from, MAX_RANGE_DAYS - 1) < to) {
    throw new ToolInputError(
      `Período inválido de ${from} a ${to}: esperado "de" até "ate", no máximo ${MAX_RANGE_DAYS} dias`,
    );
  }
  return { from, to };
}

/**
 * Datas de início e fim (inclusivas) de um período pronto ou de um intervalo.
 *
 * @example resolvePeriod({ preset: 'mes_passado' }, '2026-12-11') // { from: '2026-11-01', to: '2026-11-30' }
 */
export function resolvePeriod(period: PeriodInput, today: string): DateRange {
  if ('preset' in period) return PRESETS[period.preset](today);
  return checkedRange(period.de, period.ate);
}
