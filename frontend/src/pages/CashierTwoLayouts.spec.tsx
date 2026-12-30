import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { passStepLock } from '../test-support/board-night';
import { FakeApiClient } from '../test-support/fake-api-client';
import {
  click,
  fillCustomer,
  MENU,
  type,
} from '../test-support/render-cashier';
import {
  APP_NIGHT,
  reopenCashierApp,
} from '../test-support/render-cashier-app';
import { orderFixture } from '../test-support/order-fixture';

// Um pedido só, os dois layouts (2026-12-23): o que o PC faz, o celular tem de mostrar igual, e vice-versa.

function liveNight(orders: FakeApiClient['orders'] = []) {
  const api = new FakeApiClient();
  api.liveOrders = true;
  api.role = 'ADMIN';
  api.orders = orders;
  return api;
}

/** A noite do teste, para abrir de novo no outro aparelho. */
let night: FakeApiClient;
const toBoard = async () => {
  await reopenCashierApp(night, 'pc');
  await screen.findByRole('tab', { name: /^Quadro/ });
};
const toClassic = async () => {
  await reopenCashierApp(night, 'estreita');
  await screen.findByRole('tab', { name: /^Pedidos/ });
};
async function openClassic(api: FakeApiClient) {
  night = api;
  await toClassic();
}
const goTo = (name: RegExp) =>
  userEvent.click(screen.getByRole('tab', { name }));
const row = (dayNumber: number) =>
  screen
    .getByRole('button', { name: `Ver pedido #${dayNumber}` })
    .closest('tr') as HTMLElement;
const card = (dayNumber: number) =>
  screen.findByRole('article', { name: `Pedido #${dayNumber}` });
const pressIn = (scope: HTMLElement, name: string | RegExp) =>
  userEvent.click(within(scope).getByRole('button', { name }));
const receivables = () => screen.getByRole('region', { name: 'A receber' });
const currentStep = (dayNumber: number) =>
  row(dayNumber).querySelector('[data-state="current"]');

/** Entrega em Dinheiro lançada na comanda do layout antigo. */
async function launchCashDelivery() {
  await userEvent.click(screen.getByLabelText('Entrega'));
  await fillCustomer('Marina', 'Rua das Flores');
  await type('Bairro', 'Centro');
  await userEvent.clear(screen.getByLabelText('Taxa'));
  await type('Taxa', '5');
  await type('Item', '9{Enter}');
  await userEvent.click(screen.getByLabelText('Dinheiro'));
  await userEvent.click(screen.getByRole('button', { name: /^Salvar pedido/ }));
  await screen.findByRole('button', { name: 'Ver pedido #1' });
}

/** Despacha e acerta o #1 no quadro. */
async function dispatchAndSettle() {
  await goTo(/^Quadro/);
  await pressIn(await card(1), 'Despachar');
  // A receber estava vazia, recolhida: o que chegou a abre na hora (2026-12-29).
  await screen.findByRole('region', { name: /^A receber/ });
  await within(receivables()).findByRole('article', { name: 'Pedido #1' });
  passStepLock();
  await pressIn(await card(1), 'Motoboy acertou');
  await waitFor(() =>
    expect(screen.queryByRole('article', { name: 'Pedido #1' })).toBeNull(),
  );
}

const openAccount = () =>
  orderFixture({
    id: 1,
    dayNumber: 1,
    paymentMethodId: null,
    customerName: 'Maria',
    amount: '35.20',
    status: 'DELIVERED',
  });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: APP_NIGHT });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Caixa: um pedido passa pelos dois layouts', () => {
  it('entrega em Dinheiro despachada e acertada no novo: no antigo, Entregue e "Pago · Dinheiro"', async () => {
    await openClassic(liveNight());
    await launchCashDelivery();
    await toBoard();
    await dispatchAndSettle();
    await toClassic();
    expect(currentStep(1)).toHaveTextContent('Entregue');
    expect(row(1)).toHaveTextContent('Pago · Dinheiro');
  });

  it('"Voltar um passo" no antigo volta para Saiu, e no novo ela reaparece em A receber', async () => {
    await openClassic(liveNight());
    await launchCashDelivery();
    await toBoard();
    await dispatchAndSettle();
    await toClassic();
    await click('Ver pedido #1');
    await pressIn(screen.getByRole('dialog'), 'Voltar um passo');
    await waitFor(() => expect(currentStep(1)).toHaveTextContent('Saiu'));
    await userEvent.keyboard('{Escape}');
    await toBoard();
    await goTo(/^Quadro/);
    expect(
      await within(receivables()).findByRole('article', { name: 'Pedido #1' }),
    ).toBeInTheDocument();
  });

  it('conta A pagar lançada no novo é recebida no antigo e some de A receber', async () => {
    await openClassic(liveNight());
    await toBoard();
    await goTo(/^Novo pedido/);
    await userEvent.click(
      within(
        screen.getByRole('group', { name: 'Itens do cardápio' }),
      ).getByRole('button', { name: /^X Salada/ }),
    );
    await userEvent.click(screen.getByLabelText('A pagar'));
    await type('Nome', 'Maria');
    await userEvent.click(screen.getByRole('button', { name: /^Salvar/ }));
    await screen.findByText('Pedido #1 salvo');
    await toClassic();
    await pressIn(row(1), 'Receber');
    await userEvent.keyboard('1{Enter}');
    await waitFor(() => expect(row(1)).toHaveTextContent('Pago · PIX'));
    await toBoard();
    await goTo(/^Quadro/);
    expect(await card(1)).toHaveTextContent('PIX');
    expect(
      screen.getByRole('button', { name: 'A receber nada agora' }),
    ).toBeInTheDocument();
  });

  it('pedido editado no novo aparece com os itens certos no antigo', async () => {
    const api = liveNight();
    api.products = MENU;
    await openClassic(api);
    await type('Item', '9{Enter}');
    await userEvent.click(screen.getByLabelText('PIX'));
    await userEvent.click(
      screen.getByRole('button', { name: /^Salvar pedido/ }),
    );
    await screen.findByRole('button', { name: 'Ver pedido #1' });
    await toBoard();
    await goTo(/^Quadro/);
    await pressIn(await card(1), /^Editar/);
    await type('Item', 'coca 6{Enter}');
    await userEvent.click(screen.getByRole('button', { name: /^Salvar alt/ }));
    expect(await card(1)).toHaveTextContent('Coca Cola 600ml');
    await toClassic();
    expect(row(1)).toHaveTextContent('X Salada');
    expect(row(1)).toHaveTextContent('Coca Cola 600ml');
  });

  it('a lista antiga continua dizendo Saiu, sem Despachado, busca ou "Motoboy acertou"', async () => {
    await openClassic(liveNight());
    await launchCashDelivery();
    await toBoard();
    await toClassic();
    expect(row(1)).toHaveTextContent('Saiu');
    await click('Ver pedido #1');
    const page = document.body;
    expect(page).not.toHaveTextContent('Despachado');
    expect(page).not.toHaveTextContent('Motoboy acertou');
    expect(screen.queryByRole('searchbox')).toBeNull();
  });

  it('fechar a noite no novo tem a mesma trava da conta A pagar', async () => {
    const api = liveNight([openAccount()]);
    await openClassic(api);
    await toBoard();
    await goTo(/^Relatório/);
    expect(
      await screen.findByText(
        'Receba as contas A pagar antes de fechar o dia:',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Fechar o dia' })).toBeDisabled();
    await goTo(/^Quadro/);
    await pressIn(await card(1), 'Receber');
    await userEvent.keyboard('1{Enter}');
    await waitFor(() =>
      expect(within(receivables()).queryByRole('article')).toBeNull(),
    );
    await goTo(/^Relatório/);
    await click('Fechar o dia');
    await click('Confirmar fechamento');
    await waitFor(() =>
      expect(
        api.calls.some((c) => c.path.startsWith('/closings/today/close')),
      ).toBe(true),
    );
  });
});
