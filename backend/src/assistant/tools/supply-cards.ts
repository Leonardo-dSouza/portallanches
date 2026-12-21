// Cartões das ferramentas de insumo: montados pelo backend a partir da saída (o modelo não escreve tabela).
import type { CardDraft } from '../contracts/answer-parts.js';
import { periodOptions } from '../domain/refine-options.js';
import type { ForecastOrderOutput } from './forecast-supply-order.tool.js';
import type { StockStatusOutput } from './get-stock-status.tool.js';
import type { SupplyConsumptionOutput } from './get-supply-consumption.tool.js';
import type { SupplyPricesOutput } from './get-supply-prices.tool.js';

/**
 * Cartão `stock` (sem opção: saldo é de agora); nada achado, nenhum cartão.
 *
 * @example stockCard(output)?.body.kind // 'stock'
 */
export function stockCard(output: StockStatusOutput): CardDraft | null {
  if (!output.found) return null;
  const { rows, leftOut } = output;
  return { body: { kind: 'stock', rows, leftOut }, options: [] };
}

/**
 * Cartão `forecast` com uma linha (e a conta) por insumo.
 *
 * @example forecastCard(output)?.body.kind // 'forecast'
 */
export function forecastCard(output: ForecastOrderOutput): CardDraft | null {
  if (!output.found) return null;
  return { body: { kind: 'forecast', rows: output.rows }, options: [] };
}

/**
 * Cartão `supply_prices` com os botões de período; sem compra no período, nenhum cartão.
 *
 * @example pricesCard(output, '2026-12-20')?.options.length // 5
 */
export function pricesCard(
  output: SupplyPricesOutput,
  today: string,
): CardDraft | null {
  if (!output.found || output.rows.length === 0) return null;
  const { period, rows } = output;
  const body = { kind: 'supply_prices' as const, period, rows };
  return { body, options: periodOptions(today) };
}

/**
 * Cartão `supply_consumption`: total e noites de cada insumo (o noite a noite fica só na saída).
 *
 * @example consumptionCard(output, '2026-12-20')?.body.kind // 'supply_consumption'
 */
export function consumptionCard(
  output: SupplyConsumptionOutput,
  today: string,
): CardDraft | null {
  if (!output.found) return null;
  const rows = output.rows.map((row) => ({
    supplyId: row.supplyId,
    supplyName: row.supplyName,
    countUnit: row.countUnit,
    total: row.total,
    openNights: row.openNights,
  }));
  const body = {
    kind: 'supply_consumption' as const,
    period: output.period,
    rows,
  };
  return { body, options: periodOptions(today) };
}
