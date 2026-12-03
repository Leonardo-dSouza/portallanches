import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { createStockApi } from '../api/stock-api';
import { FakeApiClient } from '../test-support/fake-api-client';
import { stockItem } from '../test-support/render-stock-page';
import { StockList } from './StockList';

function buildStockList() {
  const api = new FakeApiClient();
  const item = stockItem(1, 'iT Laranja 2L', { quantity: '12' });
  api.stockMovementsReports.set(1, {
    supply: { id: 1, name: 'iT Laranja 2L', countUnit: 'un' },
    totals: { entered: '12', sold: '0', adjusted: '0' },
    movements: [],
  });
  render(
    <StockList
      stock={createStockApi(api)}
      items={[item]}
      sections={[]}
      today="2026-09-25"
      onAdjusted={() => {}}
    />,
  );
}

describe('StockList', () => {
  it('clicar na célula do saldo abre Movimentações do insumo', async () => {
    buildStockList();
    await userEvent.click(screen.getByText('12 un'));
    expect(
      await screen.findByRole('dialog', {
        name: 'Movimentações: iT Laranja 2L',
      }),
    ).toBeInTheDocument();
  });

  it('clicar em Ajustar abre só o Ajustar, sem abrir Movimentações', async () => {
    buildStockList();
    const row = screen.getByText('iT Laranja 2L').closest('tr') as HTMLElement;
    await userEvent.click(within(row).getByRole('button', { name: 'Ajustar' }));

    expect(
      await screen.findByRole('dialog', { name: 'Ajustar iT Laranja 2L' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('dialog', { name: 'Movimentações: iT Laranja 2L' }),
    ).toBeNull();
  });

  it('com foco na linha, Enter abre Movimentações', async () => {
    buildStockList();
    const row = screen.getByText('iT Laranja 2L').closest('tr') as HTMLElement;
    row.focus();
    await userEvent.keyboard('{Enter}');

    expect(
      await screen.findByRole('dialog', {
        name: 'Movimentações: iT Laranja 2L',
      }),
    ).toBeInTheDocument();
  });
});
