import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Order, UserRole } from '../api/types';
import type { CashLayout } from '../cash-layout/cash-layout-choice';
import { writeCashLayout } from '../cash-layout/cash-layout-choice';
import {
  BOARD_NOW,
  boardNightApi,
  nightOrder,
} from '../test-support/board-night';
import { renderCashierApp } from '../test-support/render-cashier-app';

const tab = (name: RegExp) => screen.getByRole('tab', { name });
const saladLine = () =>
  screen.queryByRole('button', { name: 'Tirar X Salada' });
const link = (name: string) => screen.getByRole('link', { name });

async function openNewOrder(
  role: UserRole = 'CAIXA',
  layout: CashLayout = 'board',
) {
  writeCashLayout(localStorage, layout);
  const api = boardNightApi();
  api.role = role;
  await renderCashierApp(api);
  if (layout === 'board') await userEvent.click(tab(/^Novo pedido/));
  return api;
}

/** Um X Salada, o nome e o começo do próximo item: o pedido pela metade. */
async function typeHalfOrder() {
  const menu = screen.getByRole('group', { name: 'Itens do cardápio' });
  await userEvent.click(
    within(menu).getByRole('button', { name: /^X Salada/ }),
  );
  await userEvent.type(screen.getByLabelText('Nome'), 'Mesa da janela');
  await userEvent.type(screen.getByLabelText('Item'), 'bac');
}

async function goToStock() {
  await userEvent.click(link('Estoque'));
  await screen.findByRole('heading', { name: 'Estoque' });
}

async function backToCash() {
  await userEvent.click(link('Caixa'));
  await screen.findByRole('heading', { name: /^Caixa de / });
}

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'], now: BOARD_NOW });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('Caixa guardado atrás do Estoque', () => {
  it('o pedido pela metade continua na volta, na mesma aba e com o cursor no Qtd', async () => {
    await openNewOrder();
    await typeHalfOrder();
    await goToStock();
    expect(screen.queryByRole('tab', { name: /^Novo pedido/ })).toBeNull();
    await backToCash();
    expect(tab(/^Novo pedido/)).toHaveAttribute('aria-selected', 'true');
    expect(saladLine()).toBeVisible();
    expect(screen.getByLabelText('Nome')).toHaveValue('Mesa da janela');
    expect(screen.getByLabelText('Item')).toHaveValue('bac');
    expect(screen.getByLabelText('Qtd')).toHaveFocus();
  });

  it('o pedido guardado salva uma vez só', async () => {
    const api = await openNewOrder();
    await typeHalfOrder();
    await userEvent.clear(screen.getByLabelText('Item'));
    await goToStock();
    await backToCash();
    await userEvent.click(screen.getByRole('radio', { name: /^PIX/ }));
    await userEvent.click(screen.getByRole('button', { name: /^Salvar/ }));
    await waitFor(() => expect(saladLine()).toBeNull());
    const posts = api.calls.filter(
      ({ method, path }) => method === 'POST' && path === '/orders',
    );
    expect(posts).toHaveLength(1);
  });

  it('guardado, não consulta a noite; na volta mostra o pedido que chegou', async () => {
    const api = await openNewOrder();
    await goToStock();
    const reads = () =>
      api.calls.filter(({ path }) => path.startsWith('/orders/today')).length;
    const before = reads();
    const arrived: Order = nightOrder(40, 1, {});
    api.orders = [...api.orders, arrived];
    await backToCash();
    await userEvent.click(tab(/^Quadro/));
    expect(
      await screen.findByRole('article', { name: 'Pedido #40' }),
    ).toBeVisible();
    expect(reads()).toBe(before + 1);
  });

  it('na volta a espera dos pedidos já está na hora certa', async () => {
    const api = boardNightApi();
    api.orders = [nightOrder(1, 2, {})];
    writeCashLayout(localStorage, 'board');
    await renderCashierApp(api);
    const card = () => screen.getByRole('article', { name: 'Pedido #1' });
    expect(card()).toHaveTextContent('2 min');
    await goToStock();
    vi.setSystemTime(BOARD_NOW.getTime() + 10 * 60_000);
    await backToCash();
    await waitFor(() => expect(card()).toHaveTextContent('12 min'));
  });

  it.each<[UserRole, CashLayout]>([
    ['ADMIN', 'board'],
    ['CAIXA', 'classic'],
  ])('%s no layout %s: o Caixa sai da página, como antes', async (...who) => {
    await openNewOrder(...who);
    await goToStock();
    expect(document.querySelector('.board-screen')).toBeNull();
    expect(screen.queryAllByText(/^Caixa de /)).toHaveLength(0);
  });
});
