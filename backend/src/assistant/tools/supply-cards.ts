// Cartões das ferramentas de insumo: montados pelo backend a partir da saída (o modelo não escreve tabela).
import type {
  AnswerOption,
  CardBody,
  CardDraft,
  PeriodLabel,
  SupplyPurchasesRow,
} from '../contracts/answer-parts.js';
import {
  periodOptions,
  rememberAliasOption,
  suggestionOptions,
} from '../domain/refine-options.js';
import type { ForecastOrderOutput } from './forecast-supply-order.tool.js';
import type { StockStatusOutput } from './get-stock-status.tool.js';
import type { SupplyConsumptionOutput } from './get-supply-consumption.tool.js';
import type {
  PricedSupply,
  SupplyPricesOutput,
} from './get-supply-prices.tool.js';
import type { SupplyNotFound, SupplyTarget } from './supply-pick.js';

/** "Não achei; quis dizer…?": cada sugestão refaz a consulta com aquele insumo; sem sugestão, sem cartão. */
function notFoundCard({
  busca: query,
  suggestions,
}: SupplyNotFound): CardDraft | null {
  if (suggestions.length === 0) return null;
  const body = { kind: 'supply_not_found' as const, query, suggestions };
  return { body, options: suggestionOptions(suggestions, 'SUPPLY') };
}

/** Busca e id juntos vieram de um clique na sugestão: o segundo clique ensina o apelido. */
function rememberOptions(
  { busca, insumoId }: SupplyTarget,
  name: string | undefined,
): AnswerOption[] {
  if (busca === undefined || insumoId === undefined || !name) return [];
  return [rememberAliasOption(busca, [{ id: insumoId, name }], 'SUPPLY')];
}

/**
 * Cartão `stock` (sem opção: saldo é de agora); nada achado, nenhum cartão.
 *
 * @example stockCard(output, input)?.body.kind // 'stock'
 */
export function stockCard(
  output: StockStatusOutput,
  target: SupplyTarget,
): CardDraft | null {
  if (!output.found) return notFoundCard(output);
  const { rows, leftOut } = output;
  const options = rememberOptions(target, rows.at(0)?.name);
  return { body: { kind: 'stock', rows, leftOut }, options };
}

/**
 * Cartão `forecast` com uma linha (e a conta) por insumo.
 *
 * @example forecastCard(output, input)?.body.kind // 'forecast'
 */
export function forecastCard(
  output: ForecastOrderOutput,
  target: SupplyTarget,
): CardDraft | null {
  if (!output.found) return notFoundCard(output);
  const { rows } = output;
  const options = rememberOptions(target, rows.at(0)?.supplyName);
  return { body: { kind: 'forecast', rows }, options };
}

const purchasesRow = (row: PricedSupply): SupplyPurchasesRow => ({
  supplyId: row.supplyId,
  supplyName: row.supplyName,
  countUnit: row.countUnit,
  lowest: row.lowest,
  purchases: row.purchases ?? [],
});

/** Com as últimas compras na saída, a tabela é a delas; senão, a de preços. */
function pricesBody(period: PeriodLabel, rows: PricedSupply[]): CardBody {
  if (!rows[0].purchases) return { kind: 'supply_prices', period, rows };
  return { kind: 'supply_purchases', period, rows: rows.map(purchasesRow) };
}

/**
 * Cartão `supply_prices` (ou `supply_purchases`, com as últimas compras) e os botões de período; sem compra no período, nenhum cartão.
 *
 * @example pricesCard(output, input, '2026-12-20')?.options.length // 5
 */
export function pricesCard(
  output: SupplyPricesOutput,
  target: SupplyTarget,
  today: string,
): CardDraft | null {
  if (!output.found) return notFoundCard(output);
  if (output.rows.length === 0) return null;
  const remember = rememberOptions(target, output.rows[0].supplyName);
  return {
    body: pricesBody(output.period, output.rows),
    options: [...periodOptions(today), ...remember],
  };
}

/**
 * Cartão `supply_consumption`: total e noites de cada insumo (o noite a noite fica só na saída).
 *
 * @example consumptionCard(output, input, '2026-12-20')?.body.kind // 'supply_consumption'
 */
export function consumptionCard(
  output: SupplyConsumptionOutput,
  target: SupplyTarget,
  today: string,
): CardDraft | null {
  if (!output.found) return notFoundCard(output);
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
  const remember = rememberOptions(target, rows.at(0)?.supplyName);
  return { body, options: [...periodOptions(today), ...remember] };
}
