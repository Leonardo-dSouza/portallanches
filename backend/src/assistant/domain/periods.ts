// Períodos prontos (escolha aprovada em 11/12): o modelo escolhe "este_mes" ou um intervalo, e o backend
// resolve as datas. O modelo não faz conta de data.
import { shiftBusinessDate, weekdayOf } from '../../closing/business-date.js';
import { ToolInputError } from '../contracts/tool-input-error.js';
import { dayMonth } from './card-format.js';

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
  // Do primeiro dia com venda até hoje (Etapa 1.5: "todo período" batia no limite de 366 dias).
  'desde_o_inicio',
] as const;

export type PeriodPreset = (typeof PERIOD_PRESETS)[number];
export type PeriodInput =
  | { preset: PeriodPreset }
  | { de: string; ate: string }
  | { mes: number; ano?: number };
export type DateRange = { from: string; to: string };
/** Período com o rótulo que o cartão mostra; `clamped` = cortado nos últimos 366 dias. */
export type ResolvedPeriod = DateRange & { label: string; clamped: boolean };

/** Sem período na pergunta, o código decide (spec da Etapa 1.5: nada de perguntar "qual período?"). */
export const DEFAULT_PERIOD: PeriodInput = { preset: 'ultimas_4_semanas' };

const MAX_RANGE_DAYS = 366;

const MONTH_NAMES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

/** Como o período pronto aparece no cartão e no rótulo da pergunta salva. */
export const PRESET_LABELS: Record<PeriodPreset, string> = {
  hoje: 'hoje',
  ontem: 'ontem',
  ultimos_7_dias: 'últimos 7 dias',
  esta_semana: 'esta semana',
  semana_passada: 'semana passada',
  ultimas_4_semanas: 'últimas 4 semanas',
  este_mes: 'este mês',
  mes_passado: 'mês passado',
  desde_o_inicio: 'desde o início',
};

const firstOfMonth = (date: string): string => `${date.slice(0, 7)}-01`;

const single = (date: string): DateRange => ({ from: date, to: date });

/**
 * Corta o período nos últimos `maxDays` dias e diz isso no rótulo; dentro do limite, volta igual.
 *
 * @example limitDays({ from: '2026-10-01', to: '2026-12-15', label: 'x', clamped: false }, 31).from // '2026-11-15'
 */
export function limitDays(
  period: ResolvedPeriod,
  maxDays: number,
): ResolvedPeriod {
  const from = shiftBusinessDate(period.to, 1 - maxDays);
  if (period.from >= from) return period;
  const label = `últimos ${maxDays} dias do período`;
  return { from, to: period.to, label, clamped: true };
}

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

function lastDayOfMonth(month: string): string {
  return shiftBusinessDate(`${shiftMonth(month, 1)}-01`, -1);
}

/** Até 366 dias para trás, hoje incluso. */
const lastYear = (today: string): DateRange => ({
  from: shiftBusinessDate(today, -(MAX_RANGE_DAYS - 1)),
  to: today,
});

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
  // Sem a data da primeira venda: as somas dão o mesmo, porque antes dela não há venda.
  desde_o_inicio: lastYear,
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
 * Do dia 1 ao último dia do mês (AAAA-MM); o mês corrente vai até hoje.
 *
 * @example monthRange('2026-12', '2026-12-20') // { from: '2026-12-01', to: '2026-12-20' }
 */
export function monthRange(month: string, today: string): DateRange {
  const from = `${month}-01`;
  if (from > today) {
    throw new ToolInputError(
      `Mês ${month} ainda não começou (hoje é ${today}): esperado um mês até o atual`,
    );
  }
  const end = lastDayOfMonth(month);
  return { from, to: end < today ? end : today };
}

/** Mês dito sem ano: o mais recente cujo dia 1 não passa de hoje ("janeiro" em dezembro = janeiro deste ano). */
function monthOf(period: { mes: number; ano?: number }, today: string): string {
  const number = String(period.mes).padStart(2, '0');
  if (period.ano !== undefined) return `${period.ano}-${number}`;
  const year = Number(today.slice(0, 4));
  const thisYear = `${year}-${number}`;
  return `${thisYear}-01` <= today ? thisYear : `${year - 1}-${number}`;
}

/**
 * Nome do mês AAAA-MM, em minúsculas.
 *
 * @example monthName('2026-11') // 'novembro'
 */
export function monthName(month: string): string {
  return MONTH_NAMES[Number(month.slice(5, 7)) - 1];
}

/**
 * Mês AAAA-MM por extenso.
 *
 * @example monthLabel('2026-11') // 'novembro de 2026'
 */
export function monthLabel(month: string): string {
  return `${monthName(month)} de ${month.slice(0, 4)}`;
}

/**
 * Mês AAAA-MM deslocado de `delta` meses (negativo volta).
 *
 * @example shiftMonth('2027-01', -1) // '2026-12'
 */
export function shiftMonth(month: string, delta: number): string {
  const [year, number] = month.split('-').map(Number);
  const index = year * 12 + number - 1 + delta;
  const shifted = String((index % 12) + 1).padStart(2, '0');
  return `${Math.floor(index / 12)}-${shifted}`;
}

function rangeLabel({ from, to }: DateRange): string {
  const month = from.slice(0, 7);
  const wholeMonth = from.endsWith('-01') && to === lastDayOfMonth(month);
  return wholeMonth ? monthLabel(month) : `${dayMonth(from)} a ${dayMonth(to)}`;
}

function periodLabel(period: PeriodInput, range: DateRange): string {
  if ('preset' in period) return PRESET_LABELS[period.preset];
  if ('mes' in period) return monthLabel(range.from.slice(0, 7));
  return rangeLabel(range);
}

/**
 * Datas de início e fim (inclusivas) de um período pronto, de um mês ou de um intervalo.
 *
 * @example resolvePeriod({ preset: 'mes_passado' }, '2026-12-11') // { from: '2026-11-01', to: '2026-11-30' }
 */
export function resolvePeriod(period: PeriodInput, today: string): DateRange {
  if ('preset' in period) return PRESETS[period.preset](today);
  if ('mes' in period) return monthRange(monthOf(period, today), today);
  return checkedRange(period.de, period.ate);
}

function sinceFirstSale(
  today: string,
  firstSaleDate: string | null,
): ResolvedPeriod {
  if (firstSaleDate === null) {
    throw new ToolInputError(
      `Período desde_o_inicio sem venda registrada até ${today}: esperado um período com vendas`,
    );
  }
  const { from: oldest } = lastYear(today);
  const clamped = firstSaleDate < oldest;
  const label = clamped
    ? `desde o início (últimos ${MAX_RANGE_DAYS} dias)`
    : PRESET_LABELS.desde_o_inicio;
  return { from: clamped ? oldest : firstSaleDate, to: today, label, clamped };
}

/**
 * Período da resposta, com rótulo para o cartão. Sem período, `DEFAULT_PERIOD`; "desde o início" parte da
 * primeira venda e corta nos últimos 366 dias.
 *
 * @example resolveAnswerPeriod(undefined, '2026-12-20', null) // { from: '2026-11-23', to: '2026-12-20', label: 'últimas 4 semanas', clamped: false }
 */
export function resolveAnswerPeriod(
  input: PeriodInput | undefined,
  today: string,
  firstSaleDate: string | null,
): ResolvedPeriod {
  const period = input ?? DEFAULT_PERIOD;
  if ('preset' in period && period.preset === 'desde_o_inicio') {
    return sinceFirstSale(today, firstSaleDate);
  }
  const range = resolvePeriod(period, today);
  return { ...range, label: periodLabel(period, range), clamped: false };
}
