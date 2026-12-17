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
    expect(expenseSummary(rows, 10)).toEqual({
      total: '570.30',
      count: 4,
      byType: [
        { name: 'Assaí', count: 2, total: '300.30' },
        { name: 'Freelancers', count: 1, total: '150.00' },
        { name: 'Gás', count: 1, total: '120.00' },
      ],
    });
  });

  it('o ranking para no limite, mas o total conta todos os tipos', () => {
    const rows = [
      expense(1, 'Gás', '50.00'),
      expense(2, 'Assaí', '80.00'),
      expense(3, 'Spani', '20.00'),
    ];
    const summary = expenseSummary(rows, 2);
    expect(summary.byType.map((type) => type.name)).toEqual(['Assaí', 'Gás']);
    expect(summary).toMatchObject({ total: '150.00', count: 3 });
  });

  it('empate no valor fica em ordem alfabética', () => {
    const rows = [expense(1, 'Spani', '10.00'), expense(2, 'Assaí', '10.00')];
    expect(expenseSummary(rows, 10).byType.map((t) => t.name)).toEqual([
      'Assaí',
      'Spani',
    ]);
  });

  it('período sem gasto: zero e lista vazia', () => {
    expect(expenseSummary([], 10)).toEqual({
      total: '0.00',
      count: 0,
      byType: [],
    });
  });
});
