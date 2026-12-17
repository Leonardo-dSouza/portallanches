import { formatCents, toCents } from '../common/money.js';
import type { AnalyticsExpenseRow } from './analytics-source.js';

/** Um tipo de gasto (fornecedor, gás, freelancer…) no período. */
export interface ExpenseTypeTotal {
  name: string;
  count: number;
  total: string;
}

/**
 * Bloco "Gastos por tipo" da Análise (pedido do usuário, 2026-12-17): o que saiu do caixa nas
 * noites do período, lançado na aba Gastos. Sem "sobra": as compras vão quase todas no crédito e
 * o dinheiro sai na fatura, não na noite.
 */
export interface ExpenseSummary {
  total: string;
  count: number;
  byType: ExpenseTypeTotal[];
}

interface TypeGroup {
  name: string;
  count: number;
  cents: number;
}

/** Soma (centavos) e conta por tipo; o nome é o do cadastro hoje. */
function groupByType(rows: AnalyticsExpenseRow[]): TypeGroup[] {
  const groups = new Map<number, TypeGroup>();
  for (const row of rows) {
    const before = groups.get(row.typeId);
    groups.set(row.typeId, {
      name: row.typeName,
      count: (before?.count ?? 0) + 1,
      cents: (before?.cents ?? 0) + toCents(row.amount),
    });
  }
  return [...groups.values()];
}

/**
 * Gastos do período (função pura, centavos): o total e os tipos do maior valor ao menor, até
 * `limit`. O total soma todos, inclusive os tipos fora do ranking.
 *
 * @example expenseSummary(rows, 10).byType[0] // { name: 'Assaí', count: 3, total: '812.40' }
 */
export function expenseSummary(
  rows: AnalyticsExpenseRow[],
  limit: number,
): ExpenseSummary {
  const groups = groupByType(rows);
  const cents = groups.reduce((sum, group) => sum + group.cents, 0);
  const byType = groups
    .sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name))
    .slice(0, limit)
    .map(({ name, count, cents: total }) => ({
      name,
      count,
      total: formatCents(total),
    }));
  return { total: formatCents(cents), count: rows.length, byType };
}
