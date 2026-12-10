import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { ApiContext } from '../api/api-context';
import type { StockApi } from '../api/stock-api';
import type { StockItem, SupplyMovementsReport, UserRole } from '../api/types';
import { AuthContext } from '../auth/auth-context';
import { FakeApiClient } from '../test-support/fake-api-client';
import { orderFixture } from '../test-support/order-fixture';
import { SupplyMovementsDialog } from './SupplyMovementsDialog';

const item: StockItem = {
  supplyId: 10,
  name: 'Coca Cola 2L',
  sectionId: null,
  countUnit: 'un',
  minStock: '6',
  quantity: '8',
  lots: [],
  nextExpiry: null,
  lastMovement: null,
  oversold: null,
  flags: {
    expired: false,
    expiringSoon: false,
    belowMin: false,
    outOfStock: false,
    oversold: false,
  },
};

const report: SupplyMovementsReport = {
  supply: { id: 10, name: 'Coca Cola 2L', countUnit: 'un' },
  totals: {
    entered: '12',
    sold: '4',
    adjusted: '0',
  },
  movements: [
    {
      id: 3,
      kind: 'CHECK',
      kindLabel: 'Conferência',
      quantity: '0',
      balanceAfter: '36',
      origin: 'Conferido: 36 (sem diferença)',
      link: null,
      createdByName: 'Caixa',
      createdAt: '2026-11-06T20:00:00.000Z',
    },
    {
      id: 2,
      kind: 'SALE',
      kindLabel: 'Venda',
      quantity: '-4',
      balanceAfter: '8',
      origin: 'Pedido #665',
      link: { kind: 'order', orderId: 665, businessDate: '2026-11-05' },
      createdByName: 'Caixa',
      createdAt: '2026-11-05T20:15:00.000Z',
    },
    {
      id: 1,
      kind: 'ENTRY',
      kindLabel: 'Entrada',
      quantity: '12',
      balanceAfter: '12',
      origin: 'Gasto · Pães e Cia',
      link: { kind: 'expense', expenseId: 42, businessDate: '2026-11-01' },
      createdByName: 'Admin',
      createdAt: '2026-11-01T15:00:00.000Z',
    },
  ],
};

function setupDialog(role: UserRole = 'CAIXA', customReport = report) {
  const api = new FakeApiClient();
  api.role = role;
  api.stockMovementsReports.set(10, customReport);
  api.orders.push(
    orderFixture({
      id: 665,
      dayNumber: 665,
      customerName: 'Mesa 2',
      amount: '15.00',
    }),
  );
  const stock: StockApi = {
    listStock: async () => [],
    saveCounts: async () => {},
    getMovements: async (id, query) => {
      if (query?.kind) {
        return {
          ...customReport,
          movements: customReport.movements.filter(
            (m) => m.kind === query.kind,
          ),
        };
      }
      return api.request<SupplyMovementsReport>(
        'GET',
        `/stock/supplies/${id}/movements`,
      );
    },
  };
  render(
    <MemoryRouter>
      <AuthContext.Provider
        value={{
          status: 'authenticated',
          user: { id: 1, name: role === 'ADMIN' ? 'Admin' : 'Caixa', role },
          login: async () => {},
          logout: async () => {},
        }}
      >
        <ApiContext.Provider value={api}>
          <SupplyMovementsDialog
            supply={item}
            stock={stock}
            today="2026-11-08"
            onClose={() => {}}
          />
        </ApiContext.Provider>
      </AuthContext.Provider>
    </MemoryRouter>,
  );
  return api;
}

describe('SupplyMovementsDialog', () => {
  it('exibe totalizadores, lista movimentações e linha CHECK "Conferido: 36 (sem diferença)"', async () => {
    setupDialog('CAIXA');

    const dialog = await screen.findByRole('dialog', {
      name: 'Movimentações: Coca Cola 2L',
    });
    const summary = dialog.querySelector('.movements-summary') as HTMLElement;
    expect(within(summary).getByText('+12 un')).toBeInTheDocument();
    expect(within(summary).getByText('4 un')).toBeInTheDocument();
    expect(within(summary).getByText('0 un')).toBeInTheDocument();

    const table = within(dialog).getByRole('table');
    expect(
      within(table).getByText('Conferido: 36 (sem diferença)'),
    ).toBeInTheDocument();
    expect(within(table).getByText('Conferência')).toBeInTheDocument();
    expect(within(table).getByText('36 un')).toBeInTheDocument();
    expect(within(table).getByText('Pedido #665')).toBeInTheDocument();
    expect(within(table).getByText('Gasto · Pães e Cia')).toBeInTheDocument();

    // CAIXA não vê os links de pedido nem "Ir para o dia":
    expect(
      within(table).queryByRole('link', { name: 'Ir para o dia' }),
    ).toBeNull();
    expect(
      within(table).queryByRole('button', { name: 'Pedido #665' }),
    ).toBeNull();
  });

  it('ADMIN vê links "Pedido #665" (abre detalhe), "Gasto · Pães e Cia" e "Ir para o dia"', async () => {
    const api = setupDialog('ADMIN');

    const dialog = await screen.findByRole('dialog', {
      name: 'Movimentações: Coca Cola 2L',
    });
    const table = within(dialog).getByRole('table');

    const dayLinks = within(table).getAllByRole('link', {
      name: 'Ir para o dia',
    });
    expect(dayLinks).toHaveLength(2);
    expect(dayLinks[0]).toHaveAttribute(
      'href',
      '/analise?de=2026-11-05&ate=2026-11-05',
    );
    expect(dayLinks[1]).toHaveAttribute(
      'href',
      '/analise?de=2026-11-01&ate=2026-11-01',
    );
    expect(within(table).getByText('Gasto · Pães e Cia')).toBeInTheDocument();

    await userEvent.click(
      within(table).getByRole('button', { name: 'Pedido #665' }),
    );
    expect(
      await screen.findByRole('dialog', { name: /#665/ }),
    ).toBeInTheDocument();
    expect(
      api.calls.some((c) => c.method === 'GET' && c.path === '/orders/665'),
    ).toBe(true);
    // O cardápio abre o combo no pop-up e no Reimprimir (2026-12-10); antes ia vazio.
    expect(
      api.calls.some(
        (c) => c.method === 'GET' && c.path.startsWith('/products/for-sale'),
      ),
    ).toBe(true);
  });

  it('permite filtrar por tipo de movimentação inclusive CHECK', async () => {
    setupDialog('CAIXA');

    const dialog = await screen.findByRole('dialog', {
      name: 'Movimentações: Coca Cola 2L',
    });
    const table = within(dialog).getByRole('table');
    const select = within(dialog).getByLabelText('Tipo');
    await userEvent.selectOptions(select, 'CHECK');

    expect(
      within(table).getByText('Conferido: 36 (sem diferença)'),
    ).toBeInTheDocument();
    expect(within(table).queryByText('Pedido #665')).toBeNull();
  });

  it('exibe mensagem amigável quando não há movimentações no período', async () => {
    setupDialog('CAIXA', {
      supply: { id: 10, name: 'Coca Cola 2L', countUnit: 'un' },
      totals: { entered: '0', sold: '0', adjusted: '0' },
      movements: [],
    });

    expect(
      await screen.findByText('Nenhuma movimentação no período selecionado.'),
    ).toBeInTheDocument();
  });
});
