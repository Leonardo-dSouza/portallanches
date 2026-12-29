import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  BOARD_NOW,
  boardNightApi,
  nightOrder,
  passStepLock,
} from '../../test-support/board-night';
import type { FakeApiClient } from '../../test-support/fake-api-client';
import { FakeReceiptPrinter } from '../../test-support/fake-receipt-printer';
import { click, renderCashier } from '../../test-support/render-cashier';

const SEARCH = 'Buscar por nome ou número';

function listNight(): FakeApiClient {
  const api = boardNightApi();
  api.orders.push(
    nightOrder(3, 90, {
      customerName: 'Bia',
      canceledAt: '2026-09-22T22:24:00Z',
      cancelReason: 'Cliente desistiu',
    }),
    nightOrder(41, 2, { customerName: 'José' }),
  );
  api.fiado.due = [
    {
      orderId: 900,
      dayNumber: 7,
      businessDate: '2026-09-18',
      type: 'COUNTER',
      amount: '46.00',
      paidTotal: '20.00',
      remaining: '26.00',
      dueDate: '2026-09-22',
      customerId: 9,
      customerName: 'Nivaldo',
      customerPhone: null,
    },
  ];
  return api;
}

const goTo = (name: string) =>
  userEvent.click(screen.getByRole('tab', { name }));

async function openList(api = listNight(), printer = new FakeReceiptPrinter()) {
  await renderCashier(api, printer, undefined, '/caixa', 'board');
  await goTo('Lista');
  return api;
}

/** Os números à vista, de cima para baixo (o fiado de outra noite não tem o botão). */
const shown = () =>
  screen
    .queryAllByRole('button', { name: /^Ver pedido #/ })
    .map((button) => button.textContent);
const rowOf = (dayNumber: number) =>
  screen
    .getByRole('button', { name: `Ver pedido #${dayNumber}` })
    .closest('tr') as HTMLElement;
const search = (text: string) =>
  userEvent.type(screen.getByRole('searchbox', { name: SEARCH }), text);
const pick = (label: string, option: string) =>
  userEvent.selectOptions(
    screen.getByRole('combobox', { name: `Filtrar por ${label}` }),
    screen.getByRole('option', { name: option }),
  );

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: BOARD_NOW });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('Lista do layout novo', () => {
  it('Lista e Quadro são abas; nenhuma tecla troca uma pela outra', async () => {
    await openList();
    expect(screen.queryByRole('region', { name: 'Entrega' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Quadro' })).toBeNull();
    await goTo('Quadro');
    expect(screen.queryByRole('button', { name: 'Lista' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Entrega' })).toBeInTheDocument();
  });

  it('acha pelo nome sem acento e pelo número exato', async () => {
    await openList();
    await search('jose');
    expect(shown()).toEqual(['#41']);
    await userEvent.clear(screen.getByRole('searchbox', { name: SEARCH }));
    await search('4');
    expect(shown()).toEqual(['#4']);
  });

  it('a busca soma com os filtros', async () => {
    await openList();
    await search('ma');
    expect(shown()).toEqual(['#9']);
    await pick('tipo', 'Balcão (4)');
    expect(shown()).toEqual([]);
    expect(
      screen.getByText('Nenhum pedido com esse nome ou número.'),
    ).toBeInTheDocument();
  });

  it('acha também o fiado de outras noites pelo nome', async () => {
    await openList();
    await search('nival');
    expect(screen.getByRole('table')).toHaveTextContent('Nivaldo');
    expect(shown()).toEqual([]);
  });

  it('Status separa Despachado de Entregue, cada um com a contagem', async () => {
    await openList();
    const status = screen.getByRole('combobox', { name: 'Filtrar por status' });
    expect(
      within(status)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual([
      'Status',
      'Em preparo (10)',
      'Despachado (1)',
      'Entregue (1)',
      'Cancelado (1)',
    ]);
    await pick('status', 'Despachado (1)');
    expect(shown()).toEqual(['#4']);
    expect(screen.getByRole('table')).not.toHaveTextContent('Nivaldo');
  });

  it('Todos limpa os filtros e a busca; A pagar mostra as contas', async () => {
    await openList();
    await userEvent.click(screen.getByRole('button', { name: /^A pagar ?\d/ }));
    expect(shown()).toEqual(['#8', '#5']);
    await search('jorge');
    await userEvent.click(screen.getByRole('button', { name: /^Todos/ }));
    expect(shown()).toHaveLength(12);
    expect(screen.getByRole('searchbox', { name: SEARCH })).toHaveValue('');
  });

  it('o filtro continua depois de ir ao quadro e voltar', async () => {
    await openList();
    await pick('status', 'Entregue (1)');
    await goTo('Quadro');
    await goTo('Lista');
    expect(shown()).toEqual(['#5']);
  });

  it('a linha diz Despachado; as teclas escritas continuam', async () => {
    const printer = new FakeReceiptPrinter();
    await openList(listNight(), printer);
    expect(rowOf(4)).toHaveTextContent('Despachado');
    expect(rowOf(4)).not.toHaveTextContent('Saiu');
    const row = within(rowOf(8));
    expect(row.getByText('Editar')).toBeInTheDocument();
    expect(row.getByRole('button', { name: 'Adicionar item' })).toHaveClass(
      'row-add-item',
    );
    await userEvent.click(row.getByRole('button', { name: 'Reimprimir' }));
    expect(printer.printed).toHaveLength(1);
    await userEvent.click(row.getByRole('button', { name: 'Receber' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('Despachar e Entregar só em quem está em preparo', async () => {
    await openList();
    await pick('status', 'Status');
    const keyOf = (n: number) =>
      rowOf(n).querySelector('.order-status-cell button')?.textContent;
    expect([9, 10, 8].map(keyOf)).toEqual([
      'Despachar',
      'Entregar',
      'Entregar',
    ]);
    expect([4, 5].map(keyOf)).toEqual([undefined, undefined]);
    await pick('status', 'Cancelado (1)');
    expect(keyOf(3)).toBeUndefined();
  });

  it('clique errado: a tecla da linha vira Desfazer até a próxima ação', async () => {
    const api = await openList();
    const statusOf = (id: number) =>
      api.orders.find((o) => o.id === id)?.status;
    const press = (n: number, name: string) =>
      userEvent.click(within(rowOf(n)).getByRole('button', { name }));
    await press(9, 'Despachar');
    await within(rowOf(9)).findByText('Desfazer');
    expect(screen.queryByRole('dialog')).toBeNull();
    // O 2º clique de um clique duplo cai no Desfazer: não vale.
    await press(9, 'Desfazer: #9 despachado');
    expect(statusOf(9)).toBe('OUT_FOR_DELIVERY');
    passStepLock();
    await press(9, 'Desfazer: #9 despachado');
    await within(rowOf(9)).findByText('Despachar');
    expect(statusOf(9)).toBe('PREPARING');
    passStepLock();
    await press(9, 'Despachar');
    await within(rowOf(9)).findByText('Desfazer');
    passStepLock();
    await press(12, 'Despachar');
    await within(rowOf(12)).findByText('Desfazer');
    expect(within(rowOf(9)).queryByText('Desfazer')).toBeNull();
  });

  it('se o filtro esconde o pedido despachado, o Desfazer aparece no topo', async () => {
    await openList();
    await pick('status', 'Em preparo (10)');
    await userEvent.click(
      within(rowOf(9)).getByRole('button', { name: 'Despachar' }),
    );
    expect(await screen.findByText('#9 despachado')).toBeInTheDocument();
    expect(shown()).not.toContain('#9');
    await userEvent.click(screen.getByRole('button', { name: /^Todos/ }));
    expect(screen.queryByText('#9 despachado')).toBeNull();
    expect(within(rowOf(9)).getByText('Desfazer')).toBeInTheDocument();
  });

  it('outro aparelho já despachou: a recusa aparece e a linha se corrige', async () => {
    const api = await openList();
    api.orders = api.orders.map((order) =>
      order.id === 12 ? { ...order, status: 'OUT_FOR_DELIVERY' } : order,
    );
    await userEvent.click(
      within(rowOf(12)).getByRole('button', { name: 'Despachar' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(/#12 já está/);
    await waitFor(() => expect(rowOf(12)).toHaveTextContent('Despachado'));
  });

  it('noite fechada: a linha não anda', async () => {
    const api = listNight();
    api.closingStatus = 'CLOSED';
    await openList(api);
    expect(screen.queryByRole('button', { name: 'Despachar' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Entregar' })).toBeNull();
  });

  it('o admin desfaz o cancelamento', async () => {
    const api = listNight();
    api.role = 'ADMIN';
    await openList(api);
    await pick('status', 'Cancelado (1)');
    await click('Desfazer cancelamento do #3');
    await waitFor(() =>
      expect(api.orders.find((o) => o.id === 3)?.canceledAt).toBeNull(),
    );
  });

  it('noite sem pedido diz por onde começar', async () => {
    const api = boardNightApi();
    api.orders = [];
    await openList(api);
    expect(
      screen.getByText('Use a aba Novo pedido para lançar o primeiro.'),
    ).toBeInTheDocument();
  });
});
