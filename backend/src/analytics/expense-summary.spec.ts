import type { AnalyticsExpenseRow } from './analytics-source.js';
import { expenseSummary } from './expense-summary.js';

const expense = (
  typeId: number,
  typeName: string,
  amount: string,
): AnalyticsExpenseRow => ({ typeId, typeName, amount });

describe('expenseSummary', () => {
  it('soma por tipo, do maior valor ao menor, em centavos', () => {
    const rows = [
      expense(1, 'Gás', '120.00'),
      expense(2, 'Assaí', '300.10'),
      expense(2, 'Assaí', '0.20'),
      expense(3, 'Freelancers', '150.00'),
    ];
    expect(expenseSummary(rows)).toEqual({
      total: '570.30',
      count: 4,
      byType: [
        { name: 'Assaí', count: 2, total: '300.30' },
        { name: 'Freelancers', count: 1, total: '150.00' },
        { name: 'Gás', count: 1, total: '120.00' },
      ],
    });
  });

  it('devolve todos os tipos: o corte nos 10 maiores é da tela (o assistente responde por qualquer um)', () => {
    const rows = Array.from({ length: 12 }, (_, index) =>
      expense(index + 1, `Mercado ${index + 1}`, '10.00'),
    );
    const summary = expenseSummary(rows);
    expect(summary.byType).toHaveLength(12);
    expect(summary).toMatchObject({ total: '120.00', count: 12 });
  });

  it('empate no valor fica em ordem alfabética', () => {
    const rows = [expense(1, 'Spani', '10.00'), expense(2, 'Assaí', '10.00')];
    expect(expenseSummary(rows).byType.map((t) => t.name)).toEqual([
      'Assaí',
      'Spani',
    ]);
  });

  it('período sem gasto: zero e lista vazia', () => {
    expect(expenseSummary([])).toEqual({
      total: '0.00',
      count: 0,
      byType: [],
    });
  });
});
