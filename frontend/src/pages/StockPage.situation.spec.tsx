import { beforeEach, describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  fakeApi,
  NO_FLAGS,
  postedTo,
  renderStock,
  stockItem,
} from '../test-support/render-stock-page';

beforeEach(() => {
  localStorage.clear();
});

describe('StockPage: lista única com Ajustar', () => {
  it('mostra só os itens do GET /stock sem abas, com filtro Só com alerta', async () => {
    await renderStock();
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.getByText('2 de 3 insumos com alerta.')).toBeInTheDocument();
    expect(screen.getByText('Vence amanhã')).toBeInTheDocument();
    expect(screen.getByText('Abaixo do mínimo (4 un)')).toBeInTheDocument();
    expect(screen.getByText('26/09 · 10 un')).toBeInTheDocument();

    await userEvent.click(screen.getByLabelText('Só com alerta'));
    const rows = within(screen.getByRole('table')).getAllByRole('row');
    // Cabeçalho + título "Sem seção" + os 2 com alerta.
    expect(rows).toHaveLength(4);
    expect(screen.queryByText('Calabresa fatiada')).not.toBeInTheDocument();
  });

  it('mostra tag Zerado quando flags.outOfStock é true', async () => {
    const api = fakeApi();
    api.stockItems[2] = stockItem(3, 'Coca-Cola Zero 600ml', {
      quantity: '0',
      flags: { ...NO_FLAGS, outOfStock: true },
    });
    await renderStock(api);
    expect(screen.getByText('Zerado')).toBeInTheDocument();
  });

  it('ao clicar no nome de um insumo abre suas movimentações', async () => {
    const api = fakeApi();
    api.stockMovementsReports.set(1, {
      supply: { id: 1, name: 'iT Laranja 2L', countUnit: 'un' },
      totals: { entered: '12', sold: '2', adjusted: '0' },
      movements: [
        {
          id: 2,
          kind: 'SALE',
          kindLabel: 'Venda',
          quantity: '-2',
          balanceAfter: '10',
          origin: 'Pedido #5 de 25/09',
          link: null,
          createdByName: 'Caixa',
          createdAt: '2026-09-25T20:00:00.000Z',
        },
      ],
    });

    await renderStock(api);
    await userEvent.click(screen.getByText('iT Laranja 2L'));

    const dialog = await screen.findByRole('dialog', {
      name: 'Movimentações: iT Laranja 2L',
    });
    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByText('Pedido #5 de 25/09')).toBeInTheDocument();
  });

  it.each(['CAIXA', 'ADMIN'] as const)(
    '%s vê o botão Ajustar, confirma ajuste e atualiza a lista',
    async (role) => {
      const api = fakeApi();
      api.stockItems[2] = stockItem(3, 'Pão de Hambúrguer', {
        quantity: '40',
      });
      await renderStock(api, role);

      const row = screen
        .getByText('Pão de Hambúrguer')
        .closest('tr') as HTMLElement;
      await userEvent.click(
        within(row).getByRole('button', { name: 'Ajustar' }),
      );

      const dialog = await screen.findByRole('dialog', {
        name: 'Ajustar Pão de Hambúrguer',
      });
      await userEvent.type(
        within(dialog).getByLabelText('Quanto tem de verdade?'),
        '36',
      );
      expect(
        within(dialog).getByText('No sistema 40 → 36 (−4)'),
      ).toBeInTheDocument();

      await userEvent.click(
        within(dialog).getByRole('button', { name: 'Confirmar ajuste' }),
      );
      expect(postedTo(api, '/stock/counts')).toEqual([
        {
          items: [{ supplyId: 3, status: 'COUNTED', quantity: '36' }],
        },
      ]);
    },
  );
});
