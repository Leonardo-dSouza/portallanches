import type { PrismaClient } from '../generated/prisma/client.js';
import type { OrderEntry, OrderLine } from './order-pricing.js';
import { lastPaidNights, nestedItemData } from './order-rows.api.js';

const line = (productId: number, productName: string): OrderLine => ({
  productId,
  productName,
  menuNumber: null,
  categoryName: 'Tradicional',
  quantity: 1,
  unitPrice: '6.00',
  unitCmv: null,
  cmvComplete: false,
  removals: [],
});

describe('nestedItemData', () => {
  it('põe a chave do dono no item e em cada adicional', () => {
    const entry: OrderEntry = {
      ...line(9, 'X Salada'),
      note: 'sem tomate',
      choice: null,
      addons: [line(33, 'Add bacon')],
    };

    expect(nestedItemData(entry, { staffConsumptionId: 4 })).toEqual({
      ...line(9, 'X Salada'),
      note: 'sem tomate',
      staffConsumptionId: 4,
      addons: {
        create: [
          { ...line(33, 'Add bacon'), staffConsumptionId: 4, isChoice: false },
        ],
      },
    });
  });

  it('grava o pão como filha marcada, antes dos adicionais (2026-11-08)', () => {
    const entry: OrderEntry = {
      ...line(29, 'X Salada'),
      note: null,
      choice: line(67, 'Pão Brioche'),
      addons: [line(33, 'Add bacon')],
    };
    const children = nestedItemData(entry, { orderId: 7 }).addons.create;
    expect(children.map((c) => [c.productName, c.isChoice, c.orderId])).toEqual(
      [
        ['Pão Brioche', true, 7],
        ['Add bacon', false, 7],
      ],
    );
  });
});

interface PaymentRow {
  orderId: number;
  closing: { businessDate: Date };
}

/** A tabela de recebimentos já na ordem de data que a consulta pede. */
class FakePaymentsTable {
  constructor(private readonly rows: PaymentRow[]) {}

  async findMany(): Promise<PaymentRow[]> {
    return this.rows;
  }
}

const payment = (orderId: number, date: string): PaymentRow => ({
  orderId,
  closing: { businessDate: new Date(`${date}T00:00:00Z`) },
});

function prismaWith(rows: PaymentRow[]): PrismaClient {
  const fiadoPayment = new FakePaymentsTable(rows);
  return { fiadoPayment } as unknown as PrismaClient;
}

describe('lastPaidNights', () => {
  it('fica a noite mais nova de cada pedido', async () => {
    const nights = await lastPaidNights(
      prismaWith([
        payment(12, '2026-10-30'),
        payment(13, '2026-10-31'),
        payment(12, '2026-11-01'),
      ]),
      [12, 13],
    );
    expect(nights.get(12)).toBe('2026-11-01');
    expect(nights.get(13)).toBe('2026-10-31');
  });

  it('pedido sem recebimento não entra', async () => {
    const nights = await lastPaidNights(prismaWith([]), [12]);
    expect(nights.has(12)).toBe(false);
  });
});
