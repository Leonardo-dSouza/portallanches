import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FakeApiClient } from '../test-support/fake-api-client';
import { renderCashier } from '../test-support/render-cashier';

/** Cardápio de hoje com o saldo baixo das bebidas (abaixo do aviso). */
const MENU_WITH_STOCK = [
  {
    id: 5,
    name: 'Coca Cola 600ml',
    menuNumber: null,
    categoryId: 4,
    categoryName: 'Refrigerantes',
    addonCategoryId: null,
    choiceCategoryId: null,
    sortOrder: 0,
    salePrice: '7.00',
    ifoodPrice: null,
    stockLeft: 2,
    removables: [],
    bundleItems: [],
  },
  {
    id: 6,
    name: 'Coca Cola 2l',
    menuNumber: null,
    categoryId: 4,
    categoryName: 'Refrigerantes',
    addonCategoryId: null,
    choiceCategoryId: null,
    sortOrder: 0,
    salePrice: '12.00',
    ifoodPrice: null,
    stockLeft: 0,
    removables: [],
    bundleItems: [],
  },
];

function apiWithLowStock(): FakeApiClient {
  const api = new FakeApiClient();
  api.saleMenus.hoje = MENU_WITH_STOCK;
  return api;
}

describe('CashierPage: saldo das bebidas', () => {
  it('a busca mostra quanto resta e "sem estoque"', async () => {
    await renderCashier(apiWithLowStock());
    await userEvent.click(screen.getByLabelText('Item'));
    await userEvent.keyboard('coca');
    expect(await screen.findByText('restam 2')).toBeInTheDocument();
    expect(screen.getByText('sem estoque')).toBeInTheDocument();
  });

  it('vender além do saldo salva e avisa para conferir', async () => {
    const api = apiWithLowStock();
    api.stockShortfalls = [
      { supplyId: 30, supplyName: 'Coca Cola 2l', missing: '1' },
    ];
    await renderCashier(api);
    await userEvent.click(screen.getByLabelText('Item'));
    await userEvent.keyboard('coca 2{Enter}{Enter}{Enter}1{Enter}');
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Vendido além do estoque do sistema: Coca Cola 2l (faltou 1)',
    );
    expect(
      api.calls.filter((c) => c.method === 'POST' && c.path === '/orders'),
    ).toHaveLength(1);
  });

  it('409 STOCK_OUT abre o diálogo; corrigir para 2 manda a contagem e repete o salvar, que passa', async () => {
    const api = apiWithLowStock();
    api.stockOutItems = [
      {
        supplyId: 176,
        supplyName: 'Coca Cola 2l',
        available: '0',
        needed: '1',
      },
    ];
    await renderCashier(api);
    await userEvent.click(screen.getByLabelText('Item'));
    await userEvent.keyboard('coca 2{Enter}{Enter}{Enter}1{Enter}');

    const dialog = await screen.findByRole('dialog', {
      name: 'Sem estoque no sistema',
    });
    expect(
      screen.getByText('Coca Cola 2l — tem 0, o pedido pede 1'),
    ).toBeInTheDocument();
    expect(api.orders).toHaveLength(0);

    await userEvent.click(
      screen.getByRole('button', { name: 'Corrigir saldo' }),
    );
    await userEvent.type(screen.getByLabelText('Quanto tem de verdade?'), '2');
    await userEvent.click(
      screen.getByRole('button', { name: 'Salvar saldo e tentar novamente' }),
    );

    expect(
      api.calls.filter((c) => c.method === 'POST' && c.path === '/stock/counts'),
    ).toEqual([
      {
        method: 'POST',
        path: '/stock/counts',
        body: {
          items: [{ supplyId: 176, status: 'COUNTED', quantity: '2' }],
        },
      },
    ]);
    expect(
      api.calls.filter((c) => c.method === 'POST' && c.path === '/orders'),
    ).toHaveLength(2);
    expect(api.orders).toHaveLength(1);
    expect(dialog).not.toBeInTheDocument();
  });

  it('"Tirar do pedido" fecha o diálogo sem gravar nada e mantém os itens no formulário', async () => {
    const api = apiWithLowStock();
    api.stockOutItems = [
      {
        supplyId: 176,
        supplyName: 'Coca Cola 2l',
        available: '0',
        needed: '1',
      },
    ];
    await renderCashier(api);
    await userEvent.click(screen.getByLabelText('Item'));
    await userEvent.keyboard('coca 2{Enter}{Enter}{Enter}1{Enter}');

    await screen.findByRole('dialog', { name: 'Sem estoque no sistema' });
    await userEvent.click(
      screen.getByRole('button', { name: 'Tirar do pedido' }),
    );

    expect(
      screen.queryByRole('dialog', { name: 'Sem estoque no sistema' }),
    ).toBeNull();
    expect(api.orders).toHaveLength(0);
    expect(
      api.calls.filter((c) => c.method === 'POST' && c.path === '/stock/counts'),
    ).toHaveLength(0);
    // Item continua na comanda:
    expect(screen.getByText('Coca Cola 2l')).toBeInTheDocument();
  });
});
