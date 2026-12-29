import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  BOARD_NOW,
  boardNightApi,
  nightOrder,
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
