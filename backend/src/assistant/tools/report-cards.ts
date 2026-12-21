// Cartões das ferramentas que cobrem a Análise e os Custos (Etapa 1.6). Período sem movimento também vira
// cartão, sem linhas: os botões de período continuam ali e a tela diz que não houve nada.
import type { CardDraft } from '../contracts/answer-parts.js';
import { periodOptions } from '../domain/refine-options.js';
import type { ExpensesSummaryOutput } from './get-expenses-summary.tool.js';
import type {
  ProductCostsInput,
  ProductCostsOutput,
} from './get-product-costs.tool.js';
import type { SalesBreakdownOutput } from './get-sales-breakdown.tool.js';
import type { SalesByWeekdayOutput } from './get-sales-by-weekday.tool.js';
import type { SalesSummaryOutput } from './get-sales-summary.tool.js';
import type {
  TopProductsInput,
  TopProductsOutput,
} from './get-top-products.tool.js';

const withPeriods = (body: CardDraft['body'], today: string): CardDraft => ({
  body,
  options: periodOptions(today),
});

/**
 * Cartão `neighborhood_sales` ou `daily_sales`, conforme o recorte pedido.
 *
 * @example breakdownCard(output, '2026-12-21').body.kind // 'daily_sales'
 */
export function breakdownCard(
  output: SalesBreakdownOutput,
  today: string,
): CardDraft {
  if (output.por === 'bairro') {
    const { period, rows, deliveries } = output;
    const kind = 'neighborhood_sales' as const;
    return withPeriods({ kind, period, rows, deliveries }, today);
  }
  const { period, rows, total } = output;
  return withPeriods({ kind: 'daily_sales', period, rows, total }, today);
}

/**
 * Cartão `product_ranking` ou, com `por: 'categoria'`, `category_sales`.
 *
 * @example rankingCard(output, { por: 'categoria' }, '2026-12-21').body.kind // 'category_sales'
 */
export function rankingCard(
  output: TopProductsOutput,
  input: TopProductsInput,
  today: string,
): CardDraft {
  const { period, topProducts, byCategory } = output;
  if (input.por === 'categoria') {
    const kind = 'category_sales' as const;
    return withPeriods({ kind, period, rows: byCategory }, today);
  }
  const kind = 'product_ranking' as const;
  return withPeriods({ kind, period, rows: topProducts }, today);
}

/**
 * Cartão `weekday_sales`: média por noite aberta de cada dia da semana.
 *
 * @example weekdayCard(output, '2026-12-21').body.kind // 'weekday_sales'
 */
export function weekdayCard(
  output: SalesByWeekdayOutput,
  today: string,
): CardDraft {
  const { period, weekdays: rows } = output;
  return withPeriods({ kind: 'weekday_sales', period, rows }, today);
}

/**
 * Cartão `sales_summary`: o período, o anterior e a variação; o iFood à parte.
 *
 * @example summaryCard(output, '2026-12-21').body.kind // 'sales_summary'
 */
export function summaryCard(
  output: SalesSummaryOutput,
  today: string,
): CardDraft {
  const { period, totals, previous, changePercent, ifood } = output;
  const kind = 'sales_summary' as const;
  const body = { kind, period, totals, previous, changePercent, ifood };
  return withPeriods(body, today);
}

/**
 * Cartão `expenses`: cada tipo de gasto e o total; o motoboy fora da soma.
 *
 * @example expensesCard(output, '2026-12-21').body.kind // 'expenses'
 */
export function expensesCard(
  output: ExpensesSummaryOutput,
  today: string,
): CardDraft {
  const { period, expenses, motoboy } = output;
  const { byType: rows, count, total } = expenses;
  const kind = 'expenses' as const;
  return withPeriods(
    { kind, period, rows, total: { count, total }, motoboy },
    today,
  );
}

/**
 * Cartão `product_costs` com todos os lanches achados (custo é de agora: sem período); nada achado, sem cartão.
 *
 * @example costsCard(output, { filtro: 'todos', busca: null })?.body.kind // 'product_costs'
 */
export function costsCard(
  output: ProductCostsOutput,
  input: ProductCostsInput,
): CardDraft | null {
  if (output.products.length === 0) return null;
  const body = {
    kind: 'product_costs' as const,
    query: input.busca,
    onlyBelowTarget: input.filtro === 'abaixo_da_meta',
    rows: output.products,
    similarCount: output.similarCount,
  };
  return { body, options: [] };
}
