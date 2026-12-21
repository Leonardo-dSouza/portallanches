// Formatos comuns dos cartões do assistente (datas, meses e quantidades no padrão brasileiro).
import type { PeriodLabel } from '../../api/assistant-card-types';
import { formatDayMonth } from '../../history/date-keys';
import { formatMoney } from '../../api/money';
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
 * Rótulo e datas do período, para a linha pequena do título.
 *
 * @example periodSubtitle({ from: '2026-11-19', to: '2026-12-16', label: 'últimas 4 semanas', clamped: false }) // 'últimas 4 semanas · 19/11 a 16/12'
 */
export function periodSubtitle(period: PeriodLabel): string {
  const dates = periodDates(period);
  return period.label === dates ? dates : `${period.label} · ${dates}`;
}

/**
 * Dia da compra. Os cartões da Etapa 1.5 gravaram o instante inteiro: só a data interessa.
 *
 * @example noteDate('2026-12-10T15:00:00.000Z') // '10/12'
 */
export function noteDate(issuedAt: string): string {
  return formatDayMonth(issuedAt.slice(0, 10));
}

/**
 * Preço por unidade do insumo.
 *
 * @example perUnit('34.64', 'kg') // 'R$ 34,64/kg'
 */
export function perUnit(money: string, unit: string): string {
  return `${formatMoney(money)}/${unit}`;
}

/**
 * Número decimal da API com vírgula, sem mexer nas casas.
 *
 * @example formatDecimal('50.0') // '50,0'
 */
export function formatDecimal(value: string): string {
  return value.replace('.', ',');
}

/**
 * Variação com sinal; sem base de comparação, travessão.
 *
 * @example formatChange('20.0') // '+20,0%'
 */
export function formatChange(percent: string | null): string {
  if (percent === null) return '—';
  const sign = Number(percent) > 0 ? '+' : '';
  return `${sign}${formatDecimal(percent)}%`;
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
