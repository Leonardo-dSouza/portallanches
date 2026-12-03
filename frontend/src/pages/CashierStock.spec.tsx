import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { SaleMenuItem } from '../api/types';
import { FakeApiClient } from '../test-support/fake-api-client';
import { orderFixture } from '../test-support/order-fixture';
import { renderCashier } from '../test-support/render-cashier';

const COCA_600: SaleMenuItem = {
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
  stockSupplies: [
    {
      supplyId: 175,
      supplyName: 'Coca Cola 600ml',
      available: '2',
      perUnit: '1',
    },
  ],
  removables: [],
  bundleItems: [],
};

const COCA_2L: SaleMenuItem = {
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
  stockSupplies: [
    {
      supplyId: 176,
      supplyName: 'Coca Cola 2l',
      available: '0',
      perUnit: '1',
    },
  ],
  removables: [],
  bundleItems: [],
};

const X_SALADA: SaleMenuItem = {
  id: 1,
  name: 'X Salada',
  menuNumber: 9,
  categoryId: 1,
  categoryName: 'Tradicional',
  addonCategoryId: null,
  choiceCategoryId: null,
  sortOrder: 0,
  salePrice: '17.80',
  ifoodPrice: null,
  stockLeft: null,
  stockSupplies: [],
  removables: [],
  bundleItems: [],
};

const COMBO_CASAL: SaleMenuItem = {
  id: 90,
  name: 'Combo Casal',
  menuNumber: 90,
  categoryId: 5,
  categoryName: 'Combos',
  addonCategoryId: null,
  choiceCategoryId: null,
  sortOrder: 0,
  salePrice: '39.90',
  ifoodPrice: null,
  stockLeft: 0,
  stockSupplies: [
    {
      supplyId: 176,
      supplyName: 'Coca Cola 2l',
      available: '0',
      perUnit: '1',
    },
  ],
  removables: [],
  bundleItems: [
    { name: 'X Salada', quantity: 2, addon: false },
    { name: 'Coca Cola 2l', quantity: 1, addon: false },
  ],
};

function apiWithLowStock(
  menu: SaleMenuItem[] = [COCA_600, COCA_2L, X_SALADA, COMBO_CASAL],
): FakeApiClient {
  const api = new FakeApiClient();
  api.saleMenus.hoje = structuredClone(menu);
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

  it('lançar "coca 2" com stockLeft 0 abre "Sem estoque no sistema" antes de salvar, sem POST /orders', async () => {
    const api = apiWithLowStock();
    await renderCashier(api);
    await userEvent.click(screen.getByLabelText('Item'));
    await userEvent.keyboard('coca 2{Enter}');

    const dialog = await screen.findByRole('dialog', {
      name: 'Sem estoque no sistema',
    });
    expect(
      within(dialog).getByText('Coca Cola 2l — tem 0, o pedido pede 1'),
    ).toBeInTheDocument();
    expect(
      api.calls.filter((c) => c.method === 'POST' && c.path === '/orders'),
    ).toHaveLength(0);
  });

  it('"Tirar do pedido" ao lançar fecha e o item não entra no pedido', async () => {
    await renderCashier(apiWithLowStock());
    await userEvent.click(screen.getByLabelText('Item'));
    await userEvent.keyboard('coca 2{Enter}');

    await screen.findByRole('dialog', { name: 'Sem estoque no sistema' });
    await userEvent.click(
      screen.getByRole('button', { name: 'Tirar do pedido' }),
    );

    expect(
      screen.queryByRole('dialog', { name: 'Sem estoque no sistema' }),
    ).toBeNull();
    expect(
      screen.getByText('Nenhum item ainda: digite o número ou parte do nome.'),
    ).toBeInTheDocument();
  });

  it('"Corrigir saldo" ao lançar → 2 → "Salvar saldo e continuar" manda contagem, recarrega cardápio e item entra', async () => {
    const api = apiWithLowStock();
    await renderCashier(api);
    await userEvent.click(screen.getByLabelText('Item'));
    await userEvent.keyboard('coca 2{Enter}');

    await screen.findByRole('dialog', { name: 'Sem estoque no sistema' });
    await userEvent.click(
      screen.getByRole('button', { name: 'Corrigir saldo' }),
    );
    await userEvent.type(screen.getByLabelText('Quanto tem de verdade?'), '2');
    await userEvent.click(
      screen.getByRole('button', { name: 'Salvar saldo e continuar' }),
    );

    expect(
      api.calls.filter(
        (c) => c.method === 'POST' && c.path === '/stock/counts',
      ),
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
      screen.queryByRole('dialog', { name: 'Sem estoque no sistema' }),
    ).toBeNull();
    expect(
      within(screen.getByRole('list', { name: 'Itens do pedido' })).getByText(
        'Coca Cola 2l',
      ),
    ).toBeInTheDocument();

    // Cardápio recarregado: agora mostra "restam 2" na busca em vez de "sem estoque"
    await userEvent.click(screen.getByLabelText('Item'));
    await userEvent.keyboard('coca 2');
    expect(await screen.findByText('restam 2')).toBeInTheDocument();
  });

  it('Coca 600ml com stockLeft 2: lançar 2 passa; lançar a 3ª abre o aviso', async () => {
    await renderCashier(apiWithLowStock());
    await userEvent.click(screen.getByLabelText('Qtd'));
    await userEvent.keyboard('2*coca 600{Enter}');

    expect(
      screen.queryByRole('dialog', { name: 'Sem estoque no sistema' }),
    ).toBeNull();
    expect(
      within(screen.getByRole('list', { name: 'Itens do pedido' })).getByText(
        'Coca Cola 600ml',
      ),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByLabelText('Item'));
    await userEvent.keyboard('coca 600{Enter}');

    const dialog = await screen.findByRole('dialog', {
      name: 'Sem estoque no sistema',
    });
    expect(
      within(dialog).getByText('Coca Cola 600ml — tem 2, o pedido pede 3'),
    ).toBeInTheDocument();
  });

  it('combo cujo item acabou abre o aviso ao lançar e lista o insumo do item', async () => {
    await renderCashier(apiWithLowStock());
    await userEvent.click(screen.getByLabelText('Item'));
    await userEvent.keyboard('90{Enter}');

    const dialog = await screen.findByRole('dialog', {
      name: 'Sem estoque no sistema',
    });
    expect(
      within(dialog).getByText('Coca Cola 2l — tem 0, o pedido pede 1'),
    ).toBeInTheDocument();
  });

  it('editar pedido salvo com 1 Coca 2l e stockLeft 0: abrir e salvar sem mexer não abre aviso', async () => {
    const api = apiWithLowStock();
    const saved = orderFixture({
      id: 77,
      dayNumber: 1,
      type: 'COUNTER',
      diningOption: 'EAT_IN',
      amount: '12.00',
      customerName: 'Ana',
      items: [
        {
          productId: 6,
          productName: 'Coca Cola 2l',
          menuNumber: null,
          categoryName: 'Refrigerantes',
          quantity: 1,
          unitPrice: '12.00',
          note: null,
          choice: null,
          addons: [],
          removals: [],
        },
      ],
    });
    api.orders = [saved];

    await renderCashier(api);
    await userEvent.click(screen.getByRole('button', { name: 'Editar' }));

    expect(
      screen.queryByRole('dialog', { name: 'Sem estoque no sistema' }),
    ).toBeNull();
    await userEvent.click(
      screen.getByRole('button', { name: /Salvar alterações/ }),
    );
    expect(
      screen.queryByRole('dialog', { name: 'Sem estoque no sistema' }),
    ).toBeNull();
    expect(
      api.calls.filter((c) => c.method === 'PUT' && c.path === '/orders/77'),
    ).toHaveLength(1);
  });

  it('consumo interno nunca abre o aviso (continua só o "Conferir")', async () => {
    const api = apiWithLowStock();
    api.stockShortfalls = [
      { supplyId: 176, supplyName: 'Coca Cola 2l', missing: '1' },
    ];
    await renderCashier(api);
    await userEvent.click(screen.getByRole('tab', { name: /Consumo/ }));
    await userEvent.type(screen.getByLabelText('Para quem'), 'Equipe');
    await userEvent.click(screen.getByLabelText('Item'));
    await userEvent.keyboard('coca 2{Enter}');

    expect(
      screen.queryByRole('dialog', { name: 'Sem estoque no sistema' }),
    ).toBeNull();

    await userEvent.click(
      screen.getByRole('button', { name: /Salvar consumo/ }),
    );
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Consumido além do estoque do sistema: Coca Cola 2l (faltou 1)',
    );
  });

  it('vender além do saldo salva e avisa para conferir', async () => {
    const api = apiWithLowStock([COCA_600, COCA_2L]);
    api.stockShortfalls = [
      { supplyId: 30, supplyName: 'Coca Cola 600ml', missing: '1' },
    ];
    await renderCashier(api);
    await userEvent.click(screen.getByLabelText('Item'));
    await userEvent.keyboard('coca 600{Enter}{Enter}{Enter}1{Enter}');
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Vendido além do estoque do sistema: Coca Cola 600ml (faltou 1)',
    );
    expect(
      api.calls.filter((c) => c.method === 'POST' && c.path === '/orders'),
    ).toHaveLength(1);
  });

  it('409 STOCK_OUT abre o diálogo; corrigir para 2 manda a contagem e repete o salvar, que passa', async () => {
    // Dois caixas vendendo a última: o cardápio ainda mostrava 1, mas na hora de salvar já tinha acabado.
    const api = apiWithLowStock([
      COCA_600,
      {
        ...COCA_2L,
        stockLeft: 1,
        stockSupplies: [
          {
            supplyId: 176,
            supplyName: 'Coca Cola 2l',
            available: '1',
            perUnit: '1',
          },
        ],
      },
    ]);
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
      api.calls.filter(
        (c) => c.method === 'POST' && c.path === '/stock/counts',
      ),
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
    const api = apiWithLowStock([
      COCA_600,
      {
        ...COCA_2L,
        stockLeft: 1,
        stockSupplies: [
          {
            supplyId: 176,
            supplyName: 'Coca Cola 2l',
            available: '1',
            perUnit: '1',
          },
        ],
      },
    ]);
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
      api.calls.filter(
        (c) => c.method === 'POST' && c.path === '/stock/counts',
      ),
    ).toHaveLength(0);
    // Item continua na comanda:
    expect(screen.getByText('Coca Cola 2l')).toBeInTheDocument();
  });
});
