// Consumo de um insumo por noite (Tarefa 4 do assistente): cada linha gravada de pedido (balcão, entrega e
// iFood) ou de consumo interno, inclusive o pão escolhido e os adicionais, tira a composição do produto vezes
// a quantidade, menos o insumo retirado. Diferente de `orders/stock-needs.ts`, conta todos os insumos da
// composição (o pão não tem "Baixa" ligada) e usa a composição de hoje.
import { weekdayOf } from '../../closing/business-date.js';

/** Uma linha gravada (`order_items` ou `staff_consumption_items`), com a noite dela. */
export type ConsumedLine = {
  businessDate: string;
  productId: number;
  quantity: number;
  removedSupplyIds: readonly number[];
};

/** Insumo da composição em milésimos da unidade de contagem, por unidade do produto. */
export type RecipeComponent = { supplyId: number; milli: number };

/** Produto → composição (combo: a dos itens, como no cardápio). */
export type RecipeBook = ReadonlyMap<number, readonly RecipeComponent[]>;

export type DailyConsumption = { businessDate: string; milli: number };

export type WeekdayAverage = {
  weekday: number;
  nights: number;
  averageMilli: number;
};

function lineMilli(
  line: ConsumedLine,
  recipes: RecipeBook,
  supplyId: number,
): number {
  if (line.removedSupplyIds.includes(supplyId)) return 0;
  const components = recipes.get(line.productId) ?? [];
  const perUnit = components
    .filter((component) => component.supplyId === supplyId)
    .reduce((sum, component) => sum + component.milli, 0);
  return perUnit * line.quantity;
}

/**
 * Quanto do insumo saiu em cada noite aberta, na ordem de `openNights`. Noite aberta sem venda dá 0;
 * noite sem expediente não entra (não puxa a média para baixo).
 *
 * @example dailySupplyConsumption(lines, recipes, 10, ['2026-12-11']) // [{ businessDate: '2026-12-11', milli: 42000 }]
 */
export function dailySupplyConsumption(
  lines: readonly ConsumedLine[],
  recipes: RecipeBook,
  supplyId: number,
  openNights: readonly string[],
): DailyConsumption[] {
  const byNight = new Map(openNights.map((night) => [night, 0]));
  for (const line of lines) {
    const total = byNight.get(line.businessDate);
    if (total === undefined) continue;
    byNight.set(line.businessDate, total + lineMilli(line, recipes, supplyId));
  }
  return [...byNight].map(([businessDate, milli]) => ({ businessDate, milli }));
}

/**
 * Média por dia da semana (0 = domingo) sobre as noites abertas, do domingo ao sábado.
 *
 * @example averageByWeekday(daily)[0] // { weekday: 5, nights: 4, averageMilli: 46000 }
 */
export function averageByWeekday(
  daily: readonly DailyConsumption[],
): WeekdayAverage[] {
  const groups = new Map<number, number[]>();
  for (const night of daily) {
    const weekday = weekdayOf(night.businessDate);
    groups.set(weekday, [...(groups.get(weekday) ?? []), night.milli]);
  }
  return [...groups]
    .sort(([a], [b]) => a - b)
    .map(([weekday, values]) => ({
      weekday,
      nights: values.length,
      averageMilli: Math.round(
        values.reduce((a, b) => a + b, 0) / values.length,
      ),
    }));
}
