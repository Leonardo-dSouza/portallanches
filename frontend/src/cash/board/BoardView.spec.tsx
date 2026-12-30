import { act, fireEvent, render, screen } from '@testing-library/react';
import type { FiadoDueOrder } from '../../api/fiado-types';
import type { Order } from '../../api/types';
import { BOARD_NOW, nightOrder } from '../../test-support/board-night';
import { FIADO_METHOD } from '../../test-support/fake-fiado';
import type { CashDay } from '../use-cash-day';
import type { BoardKeys } from './board-keys';
import { BoardView } from './BoardView';

const CASH_ID = 2;
const delivery = (id: number) =>
  nightOrder(id, 5, { type: 'DELIVERY', paymentMethodId: CASH_ID });
const counter = (id: number, fields: Partial<Order> = {}) =>
  nightOrder(id, 5, { paymentMethodId: null, ...fields });
const eaten = (id: number) => counter(id, { status: 'DELIVERED' });
const NIVALDO = { orderId: 900, dayNumber: 7 } as FiadoDueOrder;

const dayOf = (orders: Order[], fiadoDue: FiadoDueOrder[] = []): CashDay =>
  ({
    orders,
    fiadoDue,
    zones: [],
    paymentMethods: [
      { ...FIADO_METHOD, id: CASH_ID, isFiado: false, isCash: true },
    ],
  }) as unknown as CashDay;

/** O que o quadro pediu à tela. */
class FakeBoardScreen {
  holds = 0;
  newOrders = 0;
  readonly keys = {
    actions: {
      isBusy: () => false,
      hold: () => {
        this.holds += 1;
      },
    },
  } as unknown as BoardKeys;
  readonly onNewOrder = () => {
    this.newOrders += 1;
  };
}

function renderBoard(first: CashDay) {
  const board = new FakeBoardScreen();
  const view = (day: CashDay) => (
    <BoardView
      day={day}
      now={BOARD_NOW}
      keys={board.keys}
      onShowList={() => undefined}
      onNewOrder={board.onNewOrder}
    />
  );
  const { rerender, container } = render(view(first));
  return {
    board,
    change: (day: CashDay) => rerender(view(day)),
    closed: () =>
      container.querySelector('.board')?.getAttribute('data-closed'),
    few: () =>
      container.querySelector('.board')?.hasAttribute('data-few-deliveries'),
  };
}

const rail = (name: RegExp) => screen.getByRole('button', { name });
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.useFakeTimers({ now: BOARD_NOW });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('Quadro: coluna vazia recolhe', () => {
  it.each([
    ['delivery', [counter(1), eaten(2)], /^Entrega nada em preparo$/],
    [
      'counter',
      [delivery(1), delivery(3), delivery(4), delivery(5), eaten(2)],
      /^Balcão e iFood nada em preparo$/,
    ],
    ['due', [delivery(1), counter(2)], /^A receber nada agora$/],
  ] as const)('%s', (id, orders, name) => {
    const { closed } = renderBoard(dayOf([...orders]));
    expect(closed()).toBe(id);
    expect(rail(name)).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getAllByRole('region')).toHaveLength(2);
  });

  it('A receber: o fiado de outra noite aparece na faixa e não abre a coluna', () => {
    const { closed } = renderBoard(dayOf([counter(2)], [NIVALDO]));
    expect(closed()).toBe('delivery due');
    expect(rail(/^A receber nada agora 1 fiado a cobrar$/)).toBeVisible();
  });

  it('o clique na faixa abre na hora, e o do título recolhe', () => {
    const { board, closed } = renderBoard(dayOf([counter(1), eaten(2)]));
    fireEvent.click(rail(/^Entrega( |$)/));
    expect(closed()).toBe('');
    expect(screen.getByRole('region', { name: 'Entrega' })).toHaveTextContent(
      'Nenhuma entrega em preparo.',
    );
    fireEvent.click(rail(/^Entrega( |$)/));
    expect(closed()).toBe('delivery');
    expect(board.holds).toBe(2);
  });

  it('coluna com pedido não tem tecla no título', () => {
    renderBoard(dayOf([delivery(1), counter(2), eaten(3)]));
    expect(screen.queryByRole('button', { name: /^Entrega( |$)/ })).toBeNull();
  });
});

describe('Quadro: a largura não muda debaixo do mouse', () => {
  it('despachar o último com o mouse andando não mexe nas colunas; parado, recolhe e trava', () => {
    const { board, change, closed } = renderBoard(
      dayOf([delivery(1), counter(2), eaten(3)]),
    );
    change(dayOf([counter(2), eaten(3)]));
    for (let step = 0; step < 5; step += 1) {
      wait(1000);
      fireEvent.pointerMove(document.body);
    }
    expect(closed()).toBe('');
    expect(board.holds).toBe(0);
    wait(1500);
    expect(closed()).toBe('delivery');
    expect(board.holds).toBe(1);
  });

  it('o pedido que chega abre a coluna na hora e trava as teclas (2026-12-29)', () => {
    const { board, change, closed } = renderBoard(
      dayOf([counter(1), eaten(2)]),
    );
    change(dayOf([counter(1), eaten(2), delivery(3)]));
    expect(closed()).toBe('');
    expect(screen.getByRole('article', { name: 'Pedido #3' })).toBeVisible();
    expect(board.holds).toBe(1);
  });

  it('a conta que chega abre A receber na hora', () => {
    const { change, closed } = renderBoard(dayOf([counter(1), counter(2)]));
    change(dayOf([counter(1), eaten(2)]));
    expect(closed()).toBe('delivery');
  });
});

describe('Quadro: largura da Entrega (2026-12-29)', () => {
  const nights = (count: number) =>
    dayOf([
      counter(9),
      ...Array.from({ length: count }, (_, index) => delivery(index + 1)),
    ]);

  it.each([
    [1, true],
    [3, true],
    [4, false],
  ])('com %i entregas, estreita = %s', (count, few) => {
    expect(renderBoard(nights(count)).few()).toBe(few);
  });

  it('Balcão vazio fica aberto ao lado de poucas entregas, sem tecla no título', () => {
    const { closed } = renderBoard(dayOf([delivery(1), delivery(2)]));
    expect(closed()).toBe('due');
    expect(
      screen.getByRole('region', { name: 'Balcão e iFood' }),
    ).toHaveTextContent('Nenhum pedido em preparo.');
    expect(screen.queryByRole('button', { name: /^Balcão/ })).toBeNull();
  });

  it('com a 4ª, o Balcão vazio recolhe parado; de volta a 3, reabre junto com a largura', () => {
    const { change, closed, few } = renderBoard(dayOf([1, 2, 3].map(delivery)));
    change(dayOf([1, 2, 3, 4].map(delivery)));
    expect([closed(), few()]).toEqual(['due', false]);
    wait(1500);
    expect(closed()).toBe('counter due');
    change(dayOf([1, 2, 3].map(delivery)));
    expect([closed(), few()]).toEqual(['counter due', false]);
    wait(1500);
    expect([closed(), few()]).toEqual(['due', true]);
  });

  it('a 4ª alarga na hora; ao voltar para 3, espera o caixa parar, e as duas travam', () => {
    const { board, change, few } = renderBoard(nights(3));
    change(nights(4));
    expect(few()).toBe(false);
    expect(board.holds).toBe(1);
    change(nights(3));
    wait(1000);
    fireEvent.pointerMove(document.body);
    wait(1000);
    expect(few()).toBe(false);
    wait(500);
    expect(few()).toBe(true);
    expect(board.holds).toBe(2);
  });
});

describe('Quadro todo vazio', () => {
  it('mostra uma mensagem, a tecla Novo pedido e o fiado a cobrar', () => {
    const { board, change, closed } = renderBoard(dayOf([], [NIVALDO]));
    expect(screen.getByText('Nenhum pedido no quadro')).toBeVisible();
    // Regressão de 2026-12-28: na grade das colunas, com as três recolhidas, o aviso ficava com 150 px.
    expect(closed()).toBeUndefined();
    expect(rail(/^1 fiado de outra noite a cobrar$/)).toBeVisible();
    fireEvent.click(rail(/^Novo pedido$/));
    expect(board.newOrders).toBe(1);
    change(dayOf([counter(1)]));
    expect(screen.getByRole('article', { name: 'Pedido #1' })).toBeVisible();
  });
});
