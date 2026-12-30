import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FakeApiClient } from '../../test-support/fake-api-client';
import { FAKE_MANAGER_PIN } from '../../test-support/fake-manager';
import { orderFixture } from '../../test-support/order-fixture';
import {
  click,
  MENU,
  postedBodies,
  renderCashier,
  type,
} from '../../test-support/render-cashier';

const COLA_COST = {
  productId: 5,
  unitCost: '4.10',
  purchasedAt: '2026-09-18T14:00:00.000Z',
};

function apiFor(role: 'CAIXA' | 'ADMIN') {
  const api = new FakeApiClient();
  api.role = role;
  api.productCosts = [COLA_COST];
  return api;
}

/** Dois cliques em Coca 600 e um X Salada na comanda nova. */
async function openTicket(api: FakeApiClient) {
  await renderCashier(api, undefined, undefined, '/caixa', 'board');
  await userEvent.click(screen.getByRole('tab', { name: 'Novo pedido' }));
  await click('Refrigerantes');
  const cola = () => screen.getByRole('button', { name: /^Coca Cola 600ml/ });
  await userEvent.click(cola());
  await userEvent.click(cola());
  await click('Tradicional');
  await userEvent.click(screen.getByRole('button', { name: /^X Salada/ }));
}

const discountDialog = () => screen.findByRole('dialog', { name: 'Desconto' });
const inDialog = async (name: string | RegExp) =>
  userEvent.click(within(await discountDialog()).getByRole('button', { name }));
const total = () => document.querySelector('.order-total')?.textContent;
const typeCode = async () => {
  await type('Código do gerente (6 números)', FAKE_MANAGER_PIN);
  await click('Autorizar');
};
const savedBody = async (api: FakeApiClient) => {
  await userEvent.click(screen.getByRole('button', { name: /^Salvar/ }));
  await waitFor(() => expect(postedBodies(api, '/orders')).toHaveLength(1));
  return postedBodies(api, '/orders')[0];
};

beforeEach(() => localStorage.clear());

describe('Desconto na comanda (card 23)', () => {
  it('caixa: código uma vez, um item a custo e outro de brinde no mesmo pedido', async () => {
    const api = apiFor('CAIXA');
    await openTicket(api);
    await click('Desconto');
    expect(screen.queryByRole('dialog', { name: 'Desconto' })).toBeNull();
    await typeCode();
    await inDialog(/^2× Coca Cola 600ml/);
    await inDialog('Preço de custo');
    expect(screen.getByLabelText('Preço por unidade')).toHaveValue('4,10');
    expect(
      screen.getByText('Último valor pago: R$ 4,10 na compra de 18/09'),
    ).toBeInTheDocument();
    await inDialog('Aplicar');
    await inDialog(/^1× X Salada/);
    await inDialog('Brinde');
    await inDialog('Aplicar');
    expect(await discountDialog()).toHaveTextContent('Preço de custo −R$ 5,80');
    await inDialog('Concluir');
    expect(total()).toBe('R$ 8,20');
    await userEvent.click(screen.getByLabelText('PIX'));
    expect(await savedBody(api)).toMatchObject({
      items: [
        {
          productId: 5,
          quantity: 2,
          discount: { kind: 'COST', value: '4.10' },
        },
        { productId: 1, quantity: 1, discount: { kind: 'GIFT' } },
      ],
      discountReleaseId: 'liberacao-1',
    });
  });

  it('a segunda abertura na mesma comanda não pede o código', async () => {
    await openTicket(apiFor('CAIXA'));
    await click('Desconto');
    await typeCode();
    await inDialog('Concluir');
    await click('Desconto');
    expect(await discountDialog()).toBeInTheDocument();
  });

  it('admin entra direto; tudo de brinde esconde o pagamento e vai em Dinheiro', async () => {
    const api = apiFor('ADMIN');
    await openTicket(api);
    await click('Desconto');
    await inDialog('Brinde');
    await inDialog('Aplicar');
    await type('Motivo do pedido (opcional)', 'aniversário');
    await inDialog('Concluir');
    expect(screen.getByText(/nada a receber/)).toBeInTheDocument();
    expect(screen.queryByLabelText('PIX')).toBeNull();
    const cash = api.paymentMethods.find((method) => method.isCash);
    expect(await savedBody(api)).toMatchObject({
      discount: { kind: 'GIFT' },
      discountReason: 'aniversário',
      paymentMethodId: cash?.id,
    });
  });

  it('Tirar devolve o preço; valor que não é desconto não aplica', async () => {
    await openTicket(apiFor('ADMIN'));
    await click('Desconto');
    await inDialog('Fechar por R$');
    await type('Total que o cliente paga', '30{Enter}');
    expect(await discountDialog()).toHaveTextContent('Desconto −R$ 1,80');
    await inDialog('Tirar');
    await inDialog('Fechar por R$');
    await type('Total que o cliente paga', '99');
    expect(screen.getByRole('alert')).toHaveTextContent('não é um desconto');
    await inDialog('Concluir');
    expect(total()).toBe('R$ 31,80');
  });

  it('liberação vencida ao salvar: a janela do código abre de novo e o pedido sai', async () => {
    const api = apiFor('CAIXA');
    await openTicket(api);
    await click('Desconto');
    await typeCode();
    await inDialog('Fechar por R$');
    await type('Total que o cliente paga', '30{Enter}');
    await inDialog('Concluir');
    api.discountReleases = [];
    await userEvent.click(screen.getByLabelText('PIX'));
    await userEvent.click(screen.getByRole('button', { name: /^Salvar/ }));
    expect(await screen.findByText(/^Salvar com desconto/)).toBeInTheDocument();
    await typeCode();
    await waitFor(() => expect(api.orders).toHaveLength(1));
    expect(api.orders[0].amount).toBe('30.00');
  });

  it('sem itens e no iFood, a tecla não aparece', async () => {
    const api = apiFor('ADMIN');
    api.products = MENU.map((item) => ({ ...item, ifoodPrice: '20.00' }));
    await openTicket(api);
    expect(screen.getByRole('button', { name: 'Desconto' })).toBeVisible();
    await userEvent.click(screen.getByLabelText(/iFood/));
    expect(screen.queryByRole('button', { name: 'Desconto' })).toBeNull();
    expect(screen.queryByText(/iFood não aceita desconto/)).toBeNull();
  });

  // Prova no navegador (2026-12-30): os descontos sumiam sem dizer nada.
  it('trocar para iFood avisa que os descontos saíram e mantém os itens', async () => {
    const api = apiFor('ADMIN');
    api.products = MENU.map((item) => ({ ...item, ifoodPrice: '20.00' }));
    await openTicket(api);
    await click('Desconto');
    await inDialog('Brinde');
    await inDialog('Aplicar');
    await inDialog('Concluir');
    await userEvent.click(screen.getByLabelText(/iFood/));
    expect(
      screen.getByText(
        'O iFood não aceita desconto: os descontos desta comanda saíram.',
      ),
    ).toBeVisible();
    expect(total()).toBe('R$ 60,00');
  });
});

describe('Pedido salvo com desconto', () => {
  const SAVED = orderFixture({
    amount: '7.00',
    items: [
      {
        productId: 1,
        productName: 'X Salada',
        menuNumber: 9,
        categoryName: 'Tradicional',
        quantity: 1,
        unitPrice: '17.80',
        note: null,
        choice: null,
        addons: [],
        removals: [],
        discount: '17.80',
        lineDiscount: { kind: 'GIFT', amount: '17.80' },
      },
      {
        productId: 5,
        productName: 'Coca Cola 600ml',
        menuNumber: null,
        categoryName: 'Refrigerantes',
        quantity: 1,
        unitPrice: '7.00',
        note: null,
        choice: null,
        addons: [],
        removals: [],
      },
    ],
    discount: { total: '17.80', own: null, reason: 'aniversário' },
  });

  it('o pop-up do pedido mostra o desconto do item, a soma e o motivo', async () => {
    const api = apiFor('ADMIN');
    api.orders = [SAVED];
    await renderCashier(api);
    await userEvent.click(await screen.findByText('#1'));
    const popup = await screen.findByRole('dialog');
    expect(popup).toHaveTextContent('Brinde −R$ 17,80');
    expect(popup).toHaveTextContent('Desconto (aniversário)−R$ 17,80');
  });

  it('editar mantém o brinde e diz null no item sem desconto', async () => {
    const api = apiFor('ADMIN');
    api.orders = [SAVED];
    await renderCashier(api);
    await userEvent.click(
      await screen.findByRole('button', { name: /^Editar/ }),
    );
    expect(total()).toBe('R$ 7,00');
    await userEvent.click(screen.getByRole('button', { name: /^Salvar/ }));
    await waitFor(() =>
      expect(api.calls.some((call) => call.method === 'PUT')).toBe(true),
    );
    const body = api.calls.find((call) => call.method === 'PUT')?.body;
    expect(body).toMatchObject({
      items: [
        { productId: 1, quantity: 1 },
        { productId: 5, quantity: 1, discount: null },
      ],
      discountReason: 'aniversário',
    });
    expect(JSON.stringify(body)).not.toContain('GIFT');
  });
});
