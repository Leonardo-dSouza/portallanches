import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { ApiContext } from '../api/api-context';
import type {
  ExpensePurchaseRow,
  PurchaseInvoiceRow,
} from '../api/purchase-types';
import { FakeApiClient } from '../test-support/fake-api-client';
import { PurchasesListView } from './PurchasesListView';

const INVOICES: PurchaseInvoiceRow[] = [
  {
    id: 1,
    expenseId: 10,
    vendorId: 1,
    vendorName: 'Spani',
    number: 95997,
    series: 1,
    issuedAt: '2026-11-14T19:34:00.000Z',
    itemCount: 10,
    outsideItemCount: 4,
    aboveBaseCount: 1,
    amountDue: '270.69',
    expenseAmount: '200.00',
    businessDate: '2026-11-14',
    stockEnteredAt: '2026-11-14T21:00:00.000Z',
    stockEnteredByName: 'Admin',
  },
  {
    id: 2,
    expenseId: 11,
    vendorId: 2,
    vendorName: 'Assaí',
    number: 1002,
    series: 1,
    issuedAt: '2026-11-12T14:00:00.000Z',
    itemCount: 3,
    outsideItemCount: 0,
    aboveBaseCount: 0,
    amountDue: '120.00',
    expenseAmount: '120.00',
    businessDate: '2026-11-12',
    stockEnteredAt: null,
    stockEnteredByName: null,
  },
];

const EXPENSES: ExpensePurchaseRow[] = [
  {
    expenseId: 20,
    businessDate: '2026-11-15',
    createdAt: '2026-11-15T20:00:00.000Z',
    vendorLabel: 'Pães e Cia',
    amount: '69.60',
    itemCount: 2,
    stockItemCount: 1,
    priceReview: true,
    items: [
      {
        position: 1,
        supplyId: 10,
        supplyName: 'Pão Brioche',
        quantity: '48',
        unit: 'un',
        packageName: 'pacote 48',
        amount: '69.60',
        expiresOn: '2026-11-22',
        enterStock: true,
      },
    ],
  },
];

function renderList(
  invoices: PurchaseInvoiceRow[] = INVOICES,
  expenses: ExpensePurchaseRow[] = EXPENSES,
) {
  const api = new FakeApiClient();
  api.purchases.invoices = invoices;
  api.purchases.expensePurchases = expenses;
  render(
    <ApiContext.Provider value={api}>
      <MemoryRouter>
        <PurchasesListView range={{ from: '2026-11-01', to: '2026-11-30' }} />
      </MemoryRouter>
    </ApiContext.Provider>,
  );
}

describe('PurchasesListView', () => {
  it('mostra notas e gastos juntos, mais novo primeiro, com filtro Todas / Notas / Sem nota e busca', async () => {
    renderList();
    expect(await screen.findByText('Pães e Cia')).toBeInTheDocument();

    const bodyRows = within(screen.getByRole('table'))
      .getAllByRole('row')
      .slice(1, -1);
    expect(bodyRows[0]).toHaveTextContent('Pães e Cia');
    expect(bodyRows[1]).toHaveTextContent('Spani');
    expect(bodyRows[2]).toHaveTextContent('Assaí');

    expect(screen.getByRole('button', { name: /Todas\s*3/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(
      screen.getByRole('button', { name: /Notas\s*2/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Sem nota\s*1/ }),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /Sem nota\s*1/ }));
    expect(screen.getByText('Pães e Cia')).toBeInTheDocument();
    expect(screen.queryByText('Spani')).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: /Notas\s*2/ }));
    expect(screen.queryByText('Pães e Cia')).toBeNull();
    expect(screen.getByText('Spani')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /Todas\s*3/ }));
    await userEvent.type(
      screen.getByRole('searchbox', { name: 'Buscar compra' }),
      '95997',
    );
    expect(screen.getByText('Spani')).toBeInTheDocument();
    expect(screen.queryByText('Pães e Cia')).toBeNull();
  });

  it('linha do gasto e da nota mostram valor único, "Nota R$ ..." quando difere e situações', async () => {
    renderList();
    await screen.findByText('Pães e Cia');

    const expenseRow = screen
      .getByText('Pães e Cia')
      .closest('tr') as HTMLElement;
    expect(within(expenseRow).getByText('R$ 69,60')).toBeInTheDocument();
    expect(
      within(expenseRow).getByText('Sem nota · 1 no estoque'),
    ).toBeInTheDocument();
    expect(
      within(expenseRow).getByText('Preço a conferir'),
    ).toBeInTheDocument();

    const spaniRow = screen.getByText('Spani').closest('tr') as HTMLElement;
    expect(within(spaniRow).getByText('R$ 200,00')).toBeInTheDocument();
    expect(within(spaniRow).getByText('Nota R$ 270,69')).toBeInTheDocument();
    expect(within(spaniRow).getByText('4 fora')).toBeInTheDocument();
    expect(within(spaniRow).getByText('1 acima da base')).toBeInTheDocument();
    expect(
      within(spaniRow).getByText('No estoque · 14/11 · Admin'),
    ).toBeInTheDocument();

    const assaiRow = screen.getByText('Assaí').closest('tr') as HTMLElement;
    expect(within(assaiRow).getByText('R$ 120,00')).toBeInTheDocument();
    expect(within(assaiRow).queryByText(/^Nota /)).toBeNull();
  });

  it('"Ver" do gasto abre ExpensePurchaseDialog com os itens e o link do dia', async () => {
    renderList();
    await screen.findByText('Pães e Cia');

    const expenseRow = screen
      .getByText('Pães e Cia')
      .closest('tr') as HTMLElement;
    await userEvent.click(
      within(expenseRow).getByRole('button', { name: /Ver/ }),
    );

    const dialog = await screen.findByRole('dialog', { name: 'Pães e Cia' });
    expect(within(dialog).getByText('Pão Brioche')).toBeInTheDocument();
    expect(within(dialog).getByText('48 un (pacote 48)')).toBeInTheDocument();
    expect(
      within(dialog).getByRole('link', { name: 'Ir para o dia' }),
    ).toHaveAttribute('href', '/analise?de=2026-11-15&ate=2026-11-15');
  });

  it('nota e cupom na mesma lista: o cupom sem número e sem hora', async () => {
    const [invoice] = INVOICES;
    const receipt = {
      ...invoice,
      id: 3,
      vendorName: 'Adega Exemplo',
      number: null,
      series: null,
    };
    renderList([invoice, receipt], []);
    const row = (await screen.findByText('Adega Exemplo')).closest('tr');
    expect(row).toHaveTextContent('Cupom sem nota fiscal');
    expect(row).toHaveTextContent('Cupom R$ 270,69');
    expect(row).not.toHaveTextContent('16:34');
    expect(
      screen.getByRole('button', { name: 'Ver o cupom de Adega Exemplo' }),
    ).toBeInTheDocument();
    expect(screen.getByText('nº 95997')).toBeInTheDocument();
  });
});
