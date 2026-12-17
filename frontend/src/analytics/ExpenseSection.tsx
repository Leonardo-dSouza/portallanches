import type { AnalyticsReport, ExpenseSummary } from '../api/analytics-types';
import { formatMoney, moneyToCents } from '../api/money';
import { AnalyticsSection } from './AnalyticsSection';
import { countLabel } from './analytics-format';
import { BarList, type BarRow } from './BarList';

const typeRows = (summary: ExpenseSummary): BarRow[] =>
  summary.byType.map((type) => ({
    key: type.name,
    label: type.name,
    value: moneyToCents(type.total),
    primary: formatMoney(type.total),
    secondary: countLabel(type.count, 'lançamento', 'lançamentos'),
  }));

/**
 * Gastos por tipo (pedido do usuário, 2026-12-17): o que foi lançado na aba Gastos das noites do
 * período, com o total em cima e os tipos do maior para o menor. Sem "sobra" (vendas menos
 * gastos): as compras vão quase todas no crédito, e o dinheiro sai na fatura, não na noite.
 *
 * @example <ExpenseSection report={report} />
 */
export function ExpenseSection({ report }: { report: AnalyticsReport }) {
  const summary = report.expenses;
  return (
    <AnalyticsSection
      title="Gastos por tipo"
      note="Os lançados na aba Gastos do caixa; fora das vendas."
    >
      {summary.count === 0 ? (
        <p className="analytics-empty">Nenhum gasto lançado no período.</p>
      ) : (
        <>
          <p className="analytics-total">
            <strong>{formatMoney(summary.total)}</strong>
            <span>
              em {countLabel(summary.count, 'lançamento', 'lançamentos')}
            </span>
          </p>
          <BarList rows={typeRows(summary)} empty="" label="Tipos de gasto" />
        </>
      )}
    </AnalyticsSection>
  );
}
