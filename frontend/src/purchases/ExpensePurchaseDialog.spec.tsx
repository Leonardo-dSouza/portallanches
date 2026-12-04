import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type { ExpensePurchaseRow } from '../api/purchase-types';
import { ExpensePurchaseDialog } from './ExpensePurchaseDialog';

const EXPENSE: ExpensePurchaseRow = {
  expenseId: 42,
  businessDate: '2026-11-15',
  createdAt: '2026-11-15T21:10:00.000Z',
  vendorLabel: 'Pães e Cia',
  amount: '109.60',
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
    {
      position: 2,
      supplyId: 11,
      supplyName: 'Alface',
      quantity: '2.5',
      unit: 'kg',
      packageName: null,
      amount: null,
      expiresOn: null,
      enterStock: false,
    },
  ],
};

describe('ExpensePurchaseDialog', () => {
  it('mostra os itens com quantidade e embalagem, valor, validade, "No estoque" e link "Ir para o dia"', () => {
    render(
      <MemoryRouter>
        <ExpensePurchaseDialog expense={EXPENSE} onClose={() => {}} />
      </MemoryRouter>,
    );

    const dialog = screen.getByRole('dialog', { name: 'Pães e Cia' });
    expect(within(dialog).getByText('R$ 109,60')).toBeInTheDocument();
    expect(
      within(dialog).getByRole('link', { name: 'Preço a conferir' }),
    ).toHaveAttribute(
      'href',
      expect.stringMatching(/^\/caixa\?data=\d{4}-\d{2}-\d{2}&gasto=\d+$/),
    );

    const paoRow = within(dialog)
      .getByText('Pão Brioche')
      .closest('tr') as HTMLElement;
    expect(within(paoRow).getByText('48 un (pacote 48)')).toBeInTheDocument();
    expect(within(paoRow).getByText('R$ 69,60')).toBeInTheDocument();
    expect(within(paoRow).getByText('22/11/2026')).toBeInTheDocument();
    expect(within(paoRow).getByText('No estoque')).toBeInTheDocument();

    const alfaceRow = within(dialog)
      .getByText('Alface')
      .closest('tr') as HTMLElement;
    expect(within(alfaceRow).getByText('2,5 kg')).toBeInTheDocument();
    expect(within(alfaceRow).getByText('Sem preço')).toBeInTheDocument();
    expect(within(alfaceRow).queryByText('No estoque')).toBeNull();

    const link = within(dialog).getByRole('link', { name: 'Ir para o dia' });
    expect(link).toHaveAttribute(
      'href',
      '/analise?de=2026-11-15&ate=2026-11-15',
    );
  });
});
