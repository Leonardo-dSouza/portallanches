import { Prisma } from '../generated/prisma/client.js';
import {
  orderDiscountColumns,
  orderDiscountOf,
} from './order-discount-columns.js';
import type { OrderEntry } from './order-pricing.js';
import { nestedItemData, toEntries } from './order-rows.api.js';

const money = (value: string) => new Prisma.Decimal(value);

describe('colunas do desconto no pedido', () => {
  it('vai e volta com o tipo e o motivo', () => {
    const discount = {
      total: '29.20',
      own: { kind: 'PERCENT', amount: '7.20' },
      reason: 'amigo',
    } as const;
    const columns = orderDiscountColumns(discount);
    const row = {
      ...columns,
      discount: money(columns.discount),
      ownDiscount: money(columns.ownDiscount),
    };
    expect(orderDiscountOf(row)).toEqual({ discount });
  });

  it('pedido antigo não ganha o campo, e tirar o desconto zera as colunas', () => {
    const columns = orderDiscountColumns(undefined);
    expect(columns).toEqual({
      discount: '0.00',
      ownDiscount: '0.00',
      discountKind: null,
      discountReason: null,
    });
    const row = { ...columns, discount: money('0'), ownDiscount: money('0') };
    expect(orderDiscountOf(row)).toEqual({});
  });
});

describe('colunas do desconto no item', () => {
  const bacon = {
    productId: 33,
    productName: 'Add bacon',
    menuNumber: null,
    categoryName: 'Adicionais',
    quantity: 1,
    unitPrice: '6.00',
    unitCmv: null,
    cmvComplete: false,
    removals: [],
    discount: '6.00',
  };
  const gift: OrderEntry = {
    ...bacon,
    productId: 9,
    productName: 'X Salada',
    unitPrice: '17.80',
    discount: '17.80',
    note: null,
    choice: null,
    addons: [bacon],
    lineDiscount: { kind: 'GIFT', amount: '23.80' },
  };

  it('o próprio fica na linha principal; cada linha guarda a parte dela', () => {
    const written = nestedItemData(gift, { orderId: 7 });
    expect(written).toMatchObject({
      discount: '17.80',
      ownDiscount: '23.80',
      discountKind: 'GIFT',
    });
    expect(written).not.toHaveProperty('lineDiscount');
    expect(written.addons.create[0].discount).toBe('6.00');
  });

  it('volta do banco igual ao que foi gravado', () => {
    const row = (id: number, parentItemId: number | null, own: string) => ({
      ...bacon,
      id,
      parentItemId,
      note: null,
      isChoice: false,
      unitPrice: money('6.00'),
      unitCmv: null,
      discount: money('6.00'),
      ownDiscount: money(own),
      discountKind: parentItemId === null ? ('GIFT' as const) : null,
    });
    const [entry] = toEntries([row(1, null, '12.00'), row(2, 1, '0')]);
    expect(entry.lineDiscount).toEqual({ kind: 'GIFT', amount: '12.00' });
    expect(entry.addons[0]).toEqual(bacon);
  });
});
