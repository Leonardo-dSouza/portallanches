// Formatos do texto dos cartões (pt-BR, sem Markdown): o mesmo texto vai para a janela do modelo e, depois,
// para o WhatsApp. Dinheiro chega como texto com 2 casas ("7183.50"), igual aos relatórios.
import type { PeriodLabel } from '../contracts/answer-parts.js';

/** Entre as partes de uma linha do texto dos cartões. */
export const CARD_SEPARATOR = ' — ';

const MONEY = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const QUANTITY = new Intl.NumberFormat('pt-BR', {
  maximumFractionDigits: 3,
});

/**
 * Valor em reais como o dono lê.
 *
 * @example brl('7183.50') // 'R$ 7.183,50'
 */
export function brl(money: string): string {
  const value = Number(money);
  const text = `R$ ${MONEY.format(Math.abs(value))}`;
  return value < 0 ? `-${text}` : text;
}

/**
 * Quantidade sem zeros sobrando, vírgula decimal.
 *
 * @example formatQuantity('40.000') // '40'
 */
export function formatQuantity(value: number | string): string {
  return QUANTITY.format(Number(value));
}

/**
 * Variação percentual com sinal e vírgula.
 *
 * @example formatPercent('20.0') // '+20,0%'
 */
export function formatPercent(percent: string): string {
  const sign = Number(percent) > 0 ? '+' : '';
  return `${sign}${percent.replace('.', ',')}%`;
}

/**
 * Data AAAA-MM-DD como dd/mm.
 *
 * @example dayMonth('2026-11-23') // '23/11'
 */
export function dayMonth(date: string): string {
  return `${date.slice(8, 10)}/${date.slice(5, 7)}`;
}

/**
 * Rótulo do período com as datas entre parênteses (sem repetir quando o rótulo já é a data).
 *
 * @example periodHeader({ from: '2026-11-23', to: '2026-12-20', label: 'últimas 4 semanas', clamped: false }) // 'últimas 4 semanas (23/11 a 20/12)'
 */
export function periodHeader(period: PeriodLabel): string {
  const dates = `${dayMonth(period.from)} a ${dayMonth(period.to)}`;
  return period.label === dates ? dates : `${period.label} (${dates})`;
}
