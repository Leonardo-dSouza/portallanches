import { screen, within } from '@testing-library/react';
import {
  fridayAnalytics,
  weekAnalytics,
} from '../test-support/analytics-report';
import { FakeApiClient } from '../test-support/fake-api-client';
import { renderAnalytics } from '../test-support/render-analytics';

const DAY_PATH = '/analise?de=2026-09-25&ate=2026-09-25';
const WEEK_PATH = '/analise?de=2026-09-22&ate=2026-09-28';

describe('Análise → gastos por tipo (2026-12-17)', () => {
  beforeEach(() => localStorage.clear());

  it('o período mostra o total e os tipos do maior para o menor', async () => {
    const api = new FakeApiClient();
    api.analyticsReport = {
      ...weekAnalytics(),
      expenses: {
        total: '420.10',
        count: 3,
        byType: [
          { name: 'Assaí', count: 2, total: '300.10' },
          { name: 'Gás', count: 1, total: '120.00' },
        ],
      },
    };
    renderAnalytics(api, WEEK_PATH);
    const block = within(
      await screen.findByRole('region', { name: 'Gastos por tipo' }),
    );
    expect(block.getByText('R$ 420,10')).toBeInTheDocument();
    expect(block.getByText('em 3 lançamentos')).toBeInTheDocument();
    const rows = within(block.getByRole('list', { name: 'Tipos de gasto' }))
      .getAllByRole('listitem')
      .map((row) => row.textContent);
    expect(rows).toEqual([
      expect.stringContaining('Assaí'),
      expect.stringContaining('Gás'),
    ]);
    expect(rows[0]).toContain('R$ 300,10');
    expect(rows[0]).toContain('2 lançamentos');
  });

  it('mostra só os 10 maiores tipos, com o total de todos', async () => {
    const api = new FakeApiClient();
    const byType = Array.from({ length: 12 }, (_, index) => ({
      name: `Mercado ${index + 1}`,
      count: 1,
      total: `${100 - index}.00`,
    }));
    api.analyticsReport = {
      ...weekAnalytics(),
      expenses: { total: '1134.00', count: 12, byType },
    };
    renderAnalytics(api, WEEK_PATH);
    const block = within(
      await screen.findByRole('region', { name: 'Gastos por tipo' }),
    );
    expect(block.getAllByRole('listitem')).toHaveLength(10);
    expect(block.getByText('em 12 lançamentos')).toBeInTheDocument();
    expect(block.getByText(/os 10 maiores/)).toBeInTheDocument();
  });

  it('período sem gasto diz que não houve', async () => {
    const api = new FakeApiClient();
    api.analyticsReport = weekAnalytics();
    renderAnalytics(api, WEEK_PATH);
    const block = within(
      await screen.findByRole('region', { name: 'Gastos por tipo' }),
    );
    expect(
      block.getByText('Nenhum gasto lançado no período.'),
    ).toBeInTheDocument();
  });

  it('num dia só o bloco não aparece: os gastos da noite já estão no fechamento', async () => {
    const api = new FakeApiClient();
    api.analyticsReport = fridayAnalytics();
    renderAnalytics(api, DAY_PATH);
    await screen.findByRole('region', { name: 'Resumo do fechamento' });
    expect(
      screen.queryByRole('region', { name: 'Gastos por tipo' }),
    ).toBeNull();
  });
});
