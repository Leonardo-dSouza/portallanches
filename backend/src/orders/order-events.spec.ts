import {
  createdOrderEvent,
  describeEntries,
  editEventsOf,
  snapshotOf,
  statusEvent,
} from './order-events.js';
import type { OrderEntry } from './order-pricing.js';

const entry = (overrides: Partial<OrderEntry>): OrderEntry => ({
  productId: 9,
  productName: 'X Salada',
  menuNumber: 9,
  categoryName: 'Tradicional',
  quantity: 2,
  unitPrice: '17.80',
  unitCmv: null,
  cmvComplete: false,
  removals: [],
  note: null,
  choice: null,
  addons: [],
  ...overrides,
});

describe('describeEntries', () => {
  it('põe a retirada depois dos adicionais e antes da observação', () => {
    const addon = entry({ productName: 'Add bacon', quantity: 2 });
    const text = describeEntries([
      entry({
        addons: [addon],
        removals: [{ supplyId: 40, supplyName: 'Ovo' }],
        note: 'bem passado',
      }),
    ]);
    expect(text).toBe('2× X Salada (+2 Add bacon, s/ Ovo, bem passado)');
  });

  it('alface e tomate tirados saem "s/ Salada" (2026-11-08)', () => {
    const text = describeEntries([
      entry({
        quantity: 1,
        removals: [
          { supplyId: 1, supplyName: 'Alface' },
          { supplyId: 2, supplyName: 'Tomate' },
        ],
      }),
    ]);
    expect(text).toBe('1× X Salada (s/ Salada)');
  });

  it('o pão vem primeiro, sem "+" (2026-11-08)', () => {
    const bun = entry({ productName: 'Pão Brioche', quantity: 1 });
    const bacon = entry({ productName: 'Add bacon', quantity: 1 });
    const text = describeEntries([
      entry({ quantity: 1, choice: bun, addons: [bacon] }),
    ]);
    expect(text).toBe('1× X Salada (Pão Brioche, +1 Add bacon)');
  });
});

describe('snapshotOf', () => {
  it('omite paymentParts em pedido de forma única', () => {
    const snap = snapshotOf({
      amount: '35.60',
      paymentMethodId: 1,
      paymentMode: null,
      items: [entry({})],
      paymentParts: [],
    });
    expect(snap.paymentParts).toBeUndefined();
  });

  it('grava paymentParts quando o pedido é dividido', () => {
    const parts = [
      { paymentMethodId: 1, paymentMode: null, amount: '20.00' },
      { paymentMethodId: 2, paymentMode: null, amount: '15.60' },
    ];
    const snap = snapshotOf({
      amount: '35.60',
      paymentMethodId: 1,
      paymentMode: null,
      items: [entry({})],
      paymentParts: parts,
    });
    expect(snap.paymentParts).toEqual(parts);
  });
});

describe('createdOrderEvent', () => {
  it('grava o retrato do pedido sem autorização de gerente', () => {
    const order = {
      amount: '30.00',
      paymentMethodId: 1,
      paymentMode: null,
      items: [],
    };
    expect(createdOrderEvent(4, order)).toEqual({
      userId: 4,
      managerAuthorized: false,
      details: { kind: 'CREATED', order: snapshotOf(order) },
    });
  });
});

describe('editEventsOf', () => {
  const before = {
    amount: '30.00',
    paymentMethodId: 1,
    paymentMode: null,
    items: [],
    status: 'DELIVERED' as const,
  };
  const after = { ...before, amount: '35.00' };

  it('só o EDITED quando o pedido não volta para a chapa', () => {
    const events = editEventsOf(4, null, { before, after, reverted: false });
    expect(events).toHaveLength(1);
    expect(events[0].details).toEqual({
      kind: 'EDITED',
      before: snapshotOf(before),
      after: snapshotOf(after),
    });
  });

  it('acrescenta o STATUS de volta para Em preparo quando reverte', () => {
    const events = editEventsOf(4, 9, { before, after, reverted: true });
    expect(events[1]).toEqual({
      userId: 4,
      managerAuthorized: false,
      details: { kind: 'STATUS', from: 'DELIVERED', to: 'PREPARING' },
    });
  });
});

describe('statusEvent', () => {
  it('passo de status sem autorização de gerente', () => {
    expect(statusEvent(2, 'PREPARING', 'OUT_FOR_DELIVERY')).toEqual({
      userId: 2,
      managerAuthorized: false,
      details: { kind: 'STATUS', from: 'PREPARING', to: 'OUT_FOR_DELIVERY' },
    });
  });
});
