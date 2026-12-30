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
import { renderCashier } from '../../test-support/render-cashier';

const open = (
  api: FakeApiClient,
  route = '/caixa',
  printer = new FakeReceiptPrinter(),
) => renderCashier(api, printer, undefined, route, 'board');
const tab = (name: string) => screen.getByRole('tab', { name });
const region = (name: string) => screen.getByRole('region', { name });
const card = (dayNumber: number) =>
  screen.getByRole('article', { name: `Pedido #${dayNumber}` });
const pressIn = (scope: HTMLElement, name: string) =>
  userEvent.click(within(scope).getByRole('button', { name }));

async function openBoard(
  api = boardNightApi(),
  printer = new FakeReceiptPrinter(),
) {
  await open(api, '/caixa', printer);
  await userEvent.click(tab('Quadro'));
  return api;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: BOARD_NOW });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('Caixa no layout novo: abas', () => {
  it('abre no Quadro, que vem primeiro; as abas são as do layout novo', async () => {
    await open(boardNightApi());
    expect(
      screen.getAllByRole('tab').map((t) => t.textContent?.replace(/\d+$/, '')),
    ) //
      .toEqual([
        'Quadro',
        'Novo pedido',
        'Lista',
        'Gastos',
        'Consumo',
        'Fiado',
        'Relatório',
      ]);
    expect(tab('Quadro')).toHaveAttribute('aria-selected', 'true');
  });

  it('a aba Quadro conta os pedidos em preparo', async () => {
    await open(boardNightApi());
    expect(tab('Quadro')).toHaveTextContent('Quadro9');
  });

  it('o número do Quadro fica vermelho só com pedido atrasado', async () => {
    const api = boardNightApi();
    await open(api);
    expect(within(tab('Quadro')).getByText('9')).toHaveAttribute('data-late');
  });

  it('sem atraso o número do Quadro não fica vermelho', async () => {
    const api = boardNightApi();
    api.orders = [nightOrder(1, 2, {})];
    await open(api);
    expect(within(tab('Quadro')).getByText('1')).not.toHaveAttribute(
      'data-late',
    );
  });

  it('o link de gasto abre em Gastos', async () => {
    await open(boardNightApi(), '/caixa?data=2026-09-22&gasto=1');
    expect(tab('Gastos')).toHaveAttribute('aria-selected', 'true');
  });

  it('a data e o Atualizar aparecem fora de Novo pedido e do Quadro', async () => {
    await openBoard();
    expect(screen.queryByRole('button', { name: 'Atualizar' })).toBeNull();
    await userEvent.click(tab('Gastos'));
    expect(
      screen.getByRole('button', { name: 'Atualizar' }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('"Abrir o caixa" aparece no topo enquanto faltar abrir', async () => {
    const api = boardNightApi();
    api.openingCash = null;
    api.role = 'ADMIN';
    await openBoard(api);
    expect(
      screen.getByRole('button', { name: 'Abrir o caixa' }),
    ).toBeInTheDocument();
  });
});

describe('Quadro: andar com o pedido', () => {
  it('Despachar tira a entrega paga da vista; Desfazer traz de volta', async () => {
    await openBoard();
    await pressIn(card(9), 'Despachar');
    expect(await screen.findByText('#9 despachado')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('article', { name: 'Pedido #9' })).toBeNull(),
    );
    passStepLock();
    await userEvent.click(screen.getByRole('button', { name: 'Desfazer' }));
    expect(
      await within(region('Entrega')).findByRole('article', {
        name: 'Pedido #9',
      }),
    ).toBeInTheDocument();
    expect(screen.queryByText('#9 despachado')).toBeNull();
  });

  it('Despachar em Dinheiro leva a A receber; "Motoboy acertou" tira', async () => {
    await openBoard();
    await pressIn(card(14), 'Despachar');
    const due = region('A receber');
    const debt = await within(due).findByRole('article', {
      name: 'Pedido #14',
    });
    passStepLock();
    await pressIn(debt, 'Motoboy acertou');
    expect(await screen.findByText('#14 acertado')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('article', { name: 'Pedido #14' })).toBeNull(),
    );
  });

  it('Entregar conta A pagar leva a A receber, com Receber e Adicionar item', async () => {
    await openBoard();
    await pressIn(card(8), 'Entregar');
    const due = region('A receber');
    const account = await within(due).findByRole('article', {
      name: 'Pedido #8',
    });
    expect(
      within(account).getByRole('button', { name: 'Adicionar item' }),
    ).toBeInTheDocument();
    await pressIn(account, 'Receber');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('com o motoboy não há Adicionar item', async () => {
    await openBoard();
    expect(
      within(card(4)).queryByRole('button', { name: 'Adicionar item' }),
    ).toBeNull();
  });

  it('recusa da API aparece como alerta', async () => {
    const api = await openBoard();
    api.orders = api.orders.map((order) =>
      order.id === 12 ? { ...order, status: 'OUT_FOR_DELIVERY' } : order,
    );
    await pressIn(card(12), 'Despachar');
    expect(await screen.findByRole('alert')).toHaveTextContent(/#12 já está/);
  });
});

describe('Quadro: A receber', () => {
  it('soma balcão e motoboy; o que está em preparo fica fora do total', async () => {
    await openBoard();
    const due = region('A receber');
    expect(within(due).getByText('R$ 97,50')).toBeInTheDocument();
    expect(due).toHaveTextContent('Ainda em preparo: #8, R$ 34,10');
  });

  it('dividido mostra e soma só a parte em Dinheiro', async () => {
    const api = boardNightApi();
    api.orders = [
      nightOrder(1, 5, {
        type: 'DELIVERY',
        status: 'OUT_FOR_DELIVERY',
        amount: '100.00',
        paymentParts: [
          { paymentMethodId: 1, paymentMode: null, amount: '20.00' },
          { paymentMethodId: 2, paymentMode: null, amount: '80.00' },
        ],
      }),
    ];
    await openBoard(api);
    expect(card(1)).toHaveTextContent('Dinheiro, parte de R$ 80,00');
    expect(region('A receber')).not.toHaveTextContent('100,00');
  });

  it('fiado de outras noites vira linha que abre a Lista', async () => {
    const api = boardNightApi();
    api.fiado.due = [
      {
        orderId: 900,
        dayNumber: 11,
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
    await openBoard(api);
    await userEvent.click(
      screen.getByRole('button', { name: '1 fiado de outra noite a cobrar' }),
    );
    expect(tab('Lista')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('table')).toHaveTextContent('Nivaldo');
  });
});

describe('Quadro: cartões', () => {
  it('30 min fica amarelo, 50 vermelho, e o título conta o atrasado', async () => {
    await openBoard();
    expect(card(7)).toHaveAttribute('data-wait', 'late');
    expect(card(12)).toHaveAttribute('data-wait', 'slow');
    expect(card(15)).toHaveAttribute('data-wait', 'ok');
    expect(region('Entrega')).toHaveTextContent('6 em preparo');
    expect(region('Entrega')).toHaveTextContent('1 atrasado');
    expect(region('Balcão e iFood')).not.toHaveTextContent('atrasado');
  });

  it('mostra itens com adicionais e retiradas, pagamento e valor', async () => {
    await openBoard();
    expect(card(9)).toHaveTextContent('2× X Bacon Salada');
    expect(card(9)).toHaveTextContent('+ cheddar, s/ Cebola');
    expect(card(9)).toHaveTextContent('PIX, pago');
    expect(card(9)).toHaveTextContent('R$ 54,80');
  });

  it('as três teclas do cartão são escritas; Imprimir fica na janela', async () => {
    const printer = new FakeReceiptPrinter();
    await openBoard(boardNightApi(), printer);
    const footer = card(7).querySelector('footer') as HTMLElement;
    expect(
      within(footer)
        .getAllByRole('button')
        .map((key) => key.textContent),
    ).toEqual(['Despachar', 'Adicionar item', 'Editar']);
    expect(footer.querySelector('svg')).toBeNull();
    await userEvent.click(within(card(7)).getByText('2× X Tudo'));
    await pressIn(screen.getByRole('dialog'), 'Reimprimir');
    expect(printer.printed).toHaveLength(1);
  });

  it('o clique no cartão abre a janela', async () => {
    await openBoard();
    await userEvent.click(within(card(7)).getByText('2× X Tudo'));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('#7 Entrega para Paulo');
    expect(
      within(dialog).getByRole('button', { name: 'Marcar como Despachado' }),
    ).toBeInTheDocument();
  });

  it('Editar leva à comanda na aba Novo pedido', async () => {
    await openBoard();
    await pressIn(card(7), 'Editar');
    expect(tab('Novo pedido')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText(/Editando/)).toBeInTheDocument();
  });

  it('tudo vazio: uma mensagem só, e a tecla leva a Novo pedido', async () => {
    const api = boardNightApi();
    api.orders = [];
    await openBoard(api);
    expect(screen.getByText('Nenhum pedido no quadro')).toBeInTheDocument();
    expect(screen.queryByRole('region')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Novo pedido' }));
    expect(tab('Novo pedido')).toHaveAttribute('aria-selected', 'true');
  });
});

describe('Quadro: noite fechada', () => {
  const tabNames = () =>
    screen.getAllByRole('tab').map((t) => t.textContent?.replace(/\d+$/, ''));

  async function openClosed(role: 'ADMIN' | 'CAIXA' = 'CAIXA') {
    const api = boardNightApi();
    api.role = role;
    api.closingStatus = 'CLOSED';
    await open(api);
    return api;
  }

  it('abre no Relatório; saem o Quadro, o Novo pedido e o Fiado', async () => {
    await openClosed();
    expect(tabNames()).toEqual(['Relatório', 'Lista', 'Gastos', 'Consumo']);
    expect(tab('Relatório')).toHaveAttribute('aria-selected', 'true');
  });

  it('a Lista mostra os pedidos, sem o quadro', async () => {
    await openClosed();
    await userEvent.click(tab('Lista'));
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Entrega' })).toBeNull();
  });

  it('reabrir é só no Relatório, e a tela continua nele', async () => {
    await openClosed('ADMIN');
    for (const name of ['Gastos', 'Consumo']) {
      await userEvent.click(tab(name));
      expect(
        screen.getByText(/Para mudar, reabra o dia no Relatório\./),
      ).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Reabrir dia' })).toBeNull();
    }
    await userEvent.click(tab('Relatório'));
    await userEvent.click(screen.getByRole('button', { name: 'Reabrir dia' }));
    await waitFor(() => expect(tabNames()).toHaveLength(7));
    expect(tab('Relatório')).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('button', { name: 'Reabrir dia' })).toBeNull();
  });

  it('reabrir sem ter escolhido aba também fica no Relatório', async () => {
    await openClosed('ADMIN');
    await userEvent.click(screen.getByRole('button', { name: 'Reabrir dia' }));
    await waitFor(() => expect(tabNames()).toHaveLength(7));
    expect(tab('Relatório')).toHaveAttribute('aria-selected', 'true');
  });

  it('noite sem pedido: a Lista não manda ao Novo pedido', async () => {
    const api = boardNightApi();
    api.orders = [];
    api.closingStatus = 'CLOSED';
    await open(api);
    await userEvent.click(tab('Lista'));
    expect(screen.getByText('A noite fechou sem pedidos.')).toBeInTheDocument();
  });
});
