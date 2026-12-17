import type { PaymentMethod } from '../api/types';
import { orderFixture } from '../test-support/order-fixture';
import { DINHEIRO, PIX } from '../test-support/order-form-fixtures';
import {
  ALL_ORDERS,
  hasSelection,
  isOpenAccount,
  matchesCriteria,
  newestFirst,
  OPEN_ACCOUNTS,
  paidWith,
  paymentOptions,
  quickCounts,
  showsFiadoDue,
  statusOptions,
  typeOptions,
  withPayment,
  withQuick,
  type OrderCriteria,
} from './order-filters';

const ORDERS = [
  orderFixture({ id: 1, type: 'COUNTER', paymentMethodId: null }),
  orderFixture({
    id: 2,
    type: 'DELIVERY',
    status: 'OUT_FOR_DELIVERY',
    paymentMethodId: PIX.id,
  }),
  orderFixture({
    id: 3,
    type: 'COUNTER',
    status: 'DELIVERED',
    paymentMethodId: DINHEIRO.id,
  }),
  orderFixture({
    id: 4,
    type: null,
    paymentMethodId: null,
    status: 'DELIVERED',
  }),
];

const CANCELED = orderFixture({
  id: 5,
  type: 'COUNTER',
  paymentMethodId: PIX.id,
  canceledAt: '2026-09-22T23:50:00Z',
  cancelReason: 'Cliente desistiu',
});

/** Dinheiro 12 + PIX 10 (card 2): a API grava a forma da 1ª parte; o PIX só está nas partes. */
const SPLIT = orderFixture({
  id: 6,
  type: 'COUNTER',
  status: 'DELIVERED',
  paymentMethodId: DINHEIRO.id,
  paymentParts: [
    { paymentMethodId: DINHEIRO.id, paymentMode: null, amount: '12.00' },
    { paymentMethodId: PIX.id, paymentMode: null, amount: '10.00' },
  ],
});

const idsOf = (criteria: OrderCriteria, orders = ORDERS) =>
  orders.filter((o) => matchesCriteria(o, criteria)).map((o) => o.id);

describe('order-filters', () => {
  it('conta aberta = balcão sem forma (o importado da planilha não conta)', () => {
    expect(ORDERS.map(isOpenAccount)).toEqual([true, false, false, false]);
  });

  it('Todos e A pagar, com a contagem de cada um', () => {
    expect(idsOf(ALL_ORDERS)).toEqual([1, 2, 3, 4]);
    expect(idsOf(OPEN_ACCOUNTS)).toEqual([1]);
    expect(quickCounts(ORDERS, 0)).toEqual({ all: 4, open: 1 });
  });

  it('os fiados do dia (de outras noites) somam no A pagar (2026-10-25)', () => {
    expect(quickCounts(ORDERS, 2)).toEqual({ all: 4, open: 3 });
  });

  it('o pagamento acha a forma única e as partes do dividido (2026-12-17)', () => {
    expect(paidWith(SPLIT, PIX.id)).toBe(true);
    expect(paidWith(SPLIT, DINHEIRO.id)).toBe(true);
    expect(paidWith(SPLIT, 99)).toBe(false);
    const orders = [...ORDERS, SPLIT];
    expect(idsOf({ ...ALL_ORDERS, paymentMethodId: PIX.id }, orders)).toEqual([
      2, 6,
    ]);
    expect(
      idsOf({ ...ALL_ORDERS, paymentMethodId: DINHEIRO.id }, orders),
    ).toEqual([3, 6]);
  });

  it('tipo e status; Entregue inclui a entrega que saiu (2026-12-17)', () => {
    expect(idsOf({ ...ALL_ORDERS, type: 'COUNTER' })).toEqual([1, 3]);
    expect(idsOf({ ...ALL_ORDERS, type: 'DELIVERY' })).toEqual([2]);
    // O importado da planilha (sem tipo) já nasceu entregue.
    expect(idsOf({ ...ALL_ORDERS, status: 'preparing' })).toEqual([1]);
    expect(idsOf({ ...ALL_ORDERS, status: 'done' })).toEqual([2, 3, 4]);
  });

  it('os seletores se somam', () => {
    const criteria: OrderCriteria = {
      ...ALL_ORDERS,
      type: 'COUNTER',
      status: 'done',
    };
    expect(idsOf(criteria)).toEqual([3]);
    expect(idsOf({ ...criteria, paymentMethodId: PIX.id })).toEqual([]);
  });

  it('o cancelado só aparece no Status Cancelado e não conta nos outros (2026-10-15)', () => {
    const orders = [...ORDERS, CANCELED];
    expect(idsOf({ ...ALL_ORDERS, status: 'canceled' }, orders)).toEqual([5]);
    expect(idsOf(ALL_ORDERS, orders)).toEqual([1, 2, 3, 4]);
    expect(idsOf({ ...ALL_ORDERS, paymentMethodId: PIX.id }, orders)).toEqual([
      2,
    ]);
    expect(quickCounts(orders, 0)).toEqual({ all: 4, open: 1 });
  });

  it('Todos limpa tudo; A pagar e a forma de pagamento se excluem', () => {
    const chosen: OrderCriteria = {
      quick: 'all',
      paymentMethodId: PIX.id,
      type: 'DELIVERY',
      status: 'done',
    };
    expect(withQuick(chosen, 'all')).toEqual(ALL_ORDERS);
    expect(withQuick(chosen, 'open')).toEqual({
      ...chosen,
      quick: 'open',
      paymentMethodId: null,
    });
    expect(withPayment(OPEN_ACCOUNTS, PIX.id)).toEqual({
      ...ALL_ORDERS,
      paymentMethodId: PIX.id,
    });
    expect(withPayment(OPEN_ACCOUNTS, null)).toEqual(OPEN_ACCOUNTS);
  });

  it('os fiados do dia só aparecem sem seletor escolhido', () => {
    expect(hasSelection(OPEN_ACCOUNTS)).toBe(false);
    expect(showsFiadoDue(ALL_ORDERS)).toBe(true);
    expect(showsFiadoDue(OPEN_ACCOUNTS)).toBe(true);
    expect(showsFiadoDue({ ...ALL_ORDERS, type: 'DELIVERY' })).toBe(false);
    expect(showsFiadoDue({ ...OPEN_ACCOUNTS, status: 'preparing' })).toBe(
      false,
    );
  });

  it('formas do seletor: ativas e usadas na noite, na ordem do cadastro', () => {
    const retired: PaymentMethod = {
      ...PIX,
      id: 7,
      name: 'Cartão velho',
      active: false,
      sortOrder: 0,
    };
    const unused: PaymentMethod = { ...retired, id: 8, name: 'Cheque' };
    // A forma do iFood é ativa, mas a API grava sozinha: só com pedido na noite.
    const ifood: PaymentMethod = {
      ...PIX,
      id: 11,
      name: 'iFood',
      sortOrder: 9,
      isIfood: true,
    };
    const orders = [
      ...ORDERS,
      SPLIT,
      CANCELED,
      orderFixture({ id: 9, paymentMethodId: 7 }),
    ];
    expect(
      paymentOptions(orders, [PIX, unused, DINHEIRO, retired, ifood]),
    ).toEqual([
      { value: 7, label: 'Cartão velho', count: 1 },
      { value: DINHEIRO.id, label: 'Dinheiro', count: 2 },
      { value: PIX.id, label: 'PIX', count: 2 },
    ]);
  });

  it('tipos do seletor: o iFood só quando a noite tem pedido dele', () => {
    expect(typeOptions(ORDERS)).toEqual([
      { value: 'COUNTER', label: 'Balcão', count: 2 },
      { value: 'DELIVERY', label: 'Entrega', count: 1 },
    ]);
    const withIfood = [...ORDERS, orderFixture({ id: 10, type: 'IFOOD' })];
    expect(typeOptions(withIfood).map((o) => o.label)).toEqual([
      'Balcão',
      'Entrega',
      'iFood',
    ]);
  });

  it('status do seletor, cada um com a contagem da noite', () => {
    expect(statusOptions([...ORDERS, CANCELED])).toEqual([
      { value: 'preparing', label: 'Em preparo', count: 1 },
      { value: 'done', label: 'Entregue', count: 3 },
      { value: 'canceled', label: 'Cancelado', count: 1 },
    ]);
  });

  it('mais novo em cima, sem mexer na lista recebida (2026-10-25)', () => {
    const received = [...ORDERS];
    expect(newestFirst(received).map((o) => o.id)).toEqual([4, 3, 2, 1]);
    expect(received.map((o) => o.id)).toEqual([1, 2, 3, 4]);
  });
});
