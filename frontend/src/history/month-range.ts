// Mês inteiro como período (AAAA-MM): o "Mês" com setas da Análise e do "Outro período…" do assistente.
import type { DateRange } from '../api/types';
import { toDateKey } from './date-keys';

const SHORT_MONTHS = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

const partsOf = (month: string): [number, number] => {
  const [year, index] = month.split('-').map(Number);
  return [year, index - 1];
};

/**
 * Mês (AAAA-MM) de uma data local.
 *
 * @example monthKeyOf(new Date(2026, 8, 22)) // '2026-09'
 */
export function monthKeyOf(date: Date): string {
  return toDateKey(date).slice(0, 7);
}

/**
 * Do dia 1 ao último dia do mês.
 *
 * @example monthRange('2026-02') // { from: '2026-02-01', to: '2026-02-28' }
 */
export function monthRange(month: string): DateRange {
  const [year, index] = partsOf(month);
  const last = new Date(year, index + 1, 0);
  return { from: `${month}-01`, to: toDateKey(last) };
}

/**
 * Mês deslocado de `delta` meses (negativo volta), atravessando o ano.
 *
 * @example shiftMonthKey('2027-01', -1) // '2026-12'
 */
export function shiftMonthKey(month: string, delta: number): string {
  const [year, index] = partsOf(month);
  return monthKeyOf(new Date(year, index + delta, 1));
}

/**
 * Rótulo curto do mês, do tamanho de um botão.
 *
 * @example monthLabel('2026-11') // 'Nov 2026'
 */
export function monthLabel(month: string): string {
  const [year, index] = partsOf(month);
  return `${SHORT_MONTHS[index]} ${year}`;
}
