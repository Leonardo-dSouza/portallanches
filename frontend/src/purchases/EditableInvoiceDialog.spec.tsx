import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ApiContext } from '../api/api-context';
import type { PurchaseInvoiceRow } from '../api/purchase-types';
import { FakeApiClient } from '../test-support/fake-api-client';
import { FakeAuth } from '../test-support/FakeAuth';
import { invoiceDetailOf } from '../test-support/invoice-fixture';
import { EditableInvoiceDialog } from './EditableInvoiceDialog';

function invoiceRow(
  fields: Partial<PurchaseInvoiceRow> = {},
): PurchaseInvoiceRow {
  return {
    id: 10,
    expenseId: 5,
    vendorId: 1,
    vendorName: 'Supermercado Modelo',
    number: 1234,
    series: 1,
    issuedAt: '2026-11-14T12:00:00.000Z',
    itemCount: 1,
    outsideItemCount: 0,
    aboveBaseCount: 0,
    amountDue: '100.00',
    expenseAmount: '100.00',
    businessDate: '2026-11-14',
    stockEnteredAt: null,
    stockEnteredByName: null,
    items: [
      {
        id: 101,
        position: 1,
        code: 'HB-01',
        description: 'Hambúrguer 56g',
        quantity: '2',
        unit: 'Cx',
        unitPrice: '50.00',
        total: '100.00',
        discount: '0.00',
        paidUnitPrice: '50.00',
        outsideBusiness: false,
        link: {
          supplyId: 10,
          supplyName: 'Hambúrguer artesanal',
          baseQuantity: '36',
          label: 'caixa',
          productName: null,
          deductOnSale: true,
        },
        alert: null,
      },
    ],
    ...fields,
  };
}

function setupApi(row: PurchaseInvoiceRow) {
  const api = new FakeApiClient();
  api.invoiceDetails[row.id] = {
    ...invoiceDetailOf(row.id, row.expenseId, row.amountDue),
    vendorName: row.vendorName,
  };
  api.purchases.invoices = [row];
  return api;
}

describe('EditableInvoiceDialog', () => {
  it('não mostra mais o botão "Lançar no estoque" (entrada vive no gasto)', async () => {
    const row = invoiceRow({
      issuedAt: '2026-11-14T12:00:00.000Z',
      stockEnteredAt: null,
    });
    const api = setupApi(row);

    render(
      <ApiContext.Provider value={api}>
        <FakeAuth role="ADMIN">
          <EditableInvoiceDialog
            invoiceId={row.id}
            purchaseInvoice={row}
            onSaved={vi.fn()}
            onClose={vi.fn()}
          />
        </FakeAuth>
      </ApiContext.Provider>,
    );

    expect(await screen.findByText('Supermercado Modelo')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Lançar no estoque/i }),
    ).not.toBeInTheDocument();
  });

  it('nota já lançada pelo gasto continua mostrando o selo "No estoque"', async () => {
    const row = invoiceRow({
      issuedAt: '2026-11-14T12:00:00.000Z',
      stockEnteredAt: '2026-11-14T15:30:00.000Z',
      stockEnteredByName: 'Admin',
    });
    const api = setupApi(row);

    render(
      <ApiContext.Provider value={api}>
        <FakeAuth role="ADMIN">
          <EditableInvoiceDialog
            invoiceId={row.id}
            purchaseInvoice={row}
            onSaved={vi.fn()}
            onClose={vi.fn()}
          />
        </FakeAuth>
      </ApiContext.Provider>,
    );

    expect(await screen.findByText('Supermercado Modelo')).toBeInTheDocument();
    expect(screen.getByText('No estoque · 14/11 · Admin')).toBeInTheDocument();
  });
});
