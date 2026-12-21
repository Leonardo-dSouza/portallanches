// Formatos comuns dos cartões do assistente (datas, meses e quantidades no padrão brasileiro).
import type { PeriodLabel } from '../../api/assistant-card-types';
import { formatDayMonth } from '../../history/date-keys';
import { formatCount } from '../forecast-rows';

/**
 * Datas do período do cartão.
 *
 * @example periodDates({ from: '2026-11-19', to: '2026-12-16', label: '', clamped: false }) // '19/11 a 16/12'
 */
export function periodDates(period: PeriodLabel): string {
  return `${formatDayMonth(period.from)} a ${formatDayMonth(period.to)}`;
}

/**
 * Mês AAAA-MM por extenso com o ano (o dia 1 em hora local: não escorrega de mês pelo fuso).
 *
 * @example monthName('2026-01') // 'janeiro de 2026'
 */
export function monthName(month: string): string {
  const [year, index] = month.split('-').map(Number);
  return new Date(year, index - 1, 1).toLocaleDateString('pt-BR', {
    month: 'long',
    year: 'numeric',
  });
}

/**
 * Quantidade (texto da API ou número) com a unidade, até 2 casas.
 *
 * @example withUnit('312.500', 'un') // '312,5 un'
 */
export function withUnit(value: string | number, unit: string): string {
  return `${formatCount(Number(value))} ${unit}`;
}
