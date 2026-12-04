import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Expense } from '../api/types';
import { FakeApiClient } from '../test-support/fake-api-client';
import { click, renderCashier } from '../test-support/render-cashier';

const COCA = {
  position: 2,
  supplyId: 13,
  supplyName: 'Coca Cola 2L',
  quantity: '6',
  countUnit: 'un',
};

function expenseWithInvoice(stockEnteredAt: string | null): Expense {
  return {
    id: 30,
    expenseTypeId: 1,
    description: 'Mercado',
    amount: '64.91',
    invoice: {
      id: 7,
      vendorName: 'Mercado Exemplo',
      issuedAt: '2026-09-22T20:00:00Z',
      itemCount: 3,
      outsideItemCount: 0,
      outsideTotal: '0.00',
      amountDue: '64.91',
      stockEnteredAt,
    },
  };
}

function setupApi(stockEnteredAt: string | null = null) {
  const api = new FakeApiClient();
  api.expenseTypes = [
    { id: 1, name: 'Mercado', nameKey: 'mercado', active: true },
  ];
  api.expenses = [expenseWithInvoice(stockEnteredAt)];
  return api;
}

async function openEdit(api: FakeApiClient) {
  await renderCashier(api);
  await userEvent.click(screen.getByRole('tab', { name: 'Gastos' }));
  await click('Editar');
}

describe('Caixa → Gastos: lançar no estoque a nota de um gasto salvo', () => {
  it('busca os itens só ao clicar e manda invoiceStock depois de confirmar', async () => {
    const api = setupApi();
    api.invoiceStockCandidates[30] = [COCA];
    await openEdit(api);
    expect(screen.queryByText('Vai entrar no estoque')).toBeNull();

    await click('Lançar no estoque');
    expect(await screen.findByLabelText('Coca Cola 2L (6 un)')).toBeChecked();
    await click('Salvar alterações');
    const confirm = await screen.findByRole('dialog', {
      name: 'Vai entrar no estoque',
    });
    await userEvent.click(
      within(confirm).getByRole('button', { name: 'Confirmar' }),
    );

    const [body] = api.calls
      .filter((c) => c.method === 'PUT' && c.path === '/expenses/30')
      .map((c) => c.body as { invoiceStock?: unknown });
    expect(body.invoiceStock).toEqual([{ position: 2, expiresOn: null }]);
  });

  it('avisa quando nenhum item da nota controla estoque', async () => {
    const api = setupApi();
    await openEdit(api);
    await click('Lançar no estoque');
    expect(
      await screen.findByText('Nenhum item da nota controla estoque.'),
    ).toBeInTheDocument();
  });

  it('nota já lançada não mostra a tecla', async () => {
    const api = setupApi('2026-09-22T23:41:00Z');
    await openEdit(api);
    expect(
      screen.getByText('Itens da nota já lançados no estoque.'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Lançar no estoque' }),
    ).toBeNull();
  });
});
