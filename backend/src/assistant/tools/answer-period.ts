import { resolveAnswerPeriod, type PeriodInput } from '../domain/periods.js';
import type { FirstSaleReader } from './tool-reads.js';

const isSinceStart = (periodo: PeriodInput | undefined): boolean =>
  periodo !== undefined &&
  'preset' in periodo &&
  periodo.preset === 'desde_o_inicio';

/**
 * Período da resposta com rótulo; a primeira venda só é lida quando o período é "desde o início".
 *
 * @example await answerPeriodOf({ mes: 11 }, '2026-12-20', records) // { from: '2026-11-01', to: '2026-11-30', label: 'novembro de 2026', clamped: false }
 */
export async function answerPeriodOf(
  periodo: PeriodInput | undefined,
  today: string,
  firstSale: FirstSaleReader,
) {
  const firstSaleDate = isSinceStart(periodo)
    ? await firstSale.firstSaleDate()
    : null;
  return resolveAnswerPeriod(periodo, today, firstSaleDate);
}
