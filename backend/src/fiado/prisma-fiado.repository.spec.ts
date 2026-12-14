import { Prisma, type PrismaClient } from '../generated/prisma/client.js';
import type { OrderEventInput } from '../orders/order-events.js';
import type { OrderEventWriter } from '../orders/orders.api.js';
import { PrismaFiadoRepository } from './prisma-fiado.repository.js';

/** A porta do histórico do pedido: guarda cada passo com o pedido dele. */
class FakeOrderEventWriter implements OrderEventWriter {
  readonly written: { orderId: number; event: OrderEventInput }[] = [];

  async write(
    _tx: Prisma.TransactionClient,
    orderId: number,
    event: OrderEventInput,
  ): Promise<void> {
    this.written.push({ orderId, event });
  }
}

const PAYMENT_ROW = {
  id: 3,
  orderId: 7,
  closingId: 12,
  amount: new Prisma.Decimal('20'),
  extra: new Prisma.Decimal('0'),
  paymentMethodId: 2,
  paymentMode: 'PIX',
  createdAt: new Date('2026-12-02T22:00:00Z'),
  canceledAt: null,
  cancelReason: null,
  closing: { businessDate: new Date('2026-12-02T00:00:00Z') },
  order: {
    dayNumber: 4,
    closing: { businessDate: new Date('2026-12-01T00:00:00Z') },
  },
};

/** Banco e transação do fiado: `canceled` diz quantos recebimentos o estorno acha ativos. */
class FakeFiadoDb {
  readonly orderUpdates: unknown[] = [];

  constructor(private readonly activeToCancel = 1) {}

  readonly fiadoPayment = {
    create: async () => PAYMENT_ROW,
    updateMany: async () => ({ count: this.activeToCancel }),
    findUniqueOrThrow: async () => PAYMENT_ROW,
  };

  readonly order = {
    update: async (args: unknown) => {
      this.orderUpdates.push(args);
    },
  };

  async $transaction<T>(work: (tx: this) => Promise<T>): Promise<T> {
    return work(this);
  }
}

const DUE_EVENT: OrderEventInput = {
  userId: 2,
  managerAuthorized: false,
  details: { kind: 'FIADO_DUE_DATE', from: null, to: '2026-12-20' },
};

function repoOver(db: FakeFiadoDb, events: FakeOrderEventWriter) {
  return new PrismaFiadoRepository(db as unknown as PrismaClient, events);
}

describe('PrismaFiadoRepository grava o passo do pedido pela porta (Bloco 6)', () => {
  it('recebimento: o passo FIADO_PAYMENT vai junto, com o que foi pago', async () => {
    const events = new FakeOrderEventWriter();

    const payment = await repoOver(new FakeFiadoDb(), events).createPayment({
      orderId: 7,
      closingId: 12,
      amount: '20.00',
      extra: '0.00',
      paymentMethodId: 2,
      paymentMode: 'PIX',
      createdById: 2,
    });

    expect(payment).toMatchObject({ id: 3, orderBusinessDate: '2026-12-01' });
    expect(events.written).toEqual([
      {
        orderId: 7,
        event: {
          userId: 2,
          managerAuthorized: false,
          details: {
            kind: 'FIADO_PAYMENT',
            payment: {
              paymentId: 3,
              amount: '20.00',
              extra: '0.00',
              paymentMethodId: 2,
              paymentMode: 'PIX',
              businessDate: '2026-12-02',
            },
          },
        },
      },
    ]);
  });

  it('estorno: grava o passo no pedido do recebimento', async () => {
    const events = new FakeOrderEventWriter();
    const cancel = { userId: 2, at: new Date(), reason: 'errado' };

    const payment = await repoOver(new FakeFiadoDb(), events).cancelPayment(
      3,
      cancel,
      DUE_EVENT,
    );

    expect(payment?.id).toBe(3);
    expect(events.written).toEqual([{ orderId: 7, event: DUE_EVENT }]);
  });

  it('estorno de recebimento já estornado: null e nenhum passo', async () => {
    const events = new FakeOrderEventWriter();
    const cancel = { userId: 2, at: new Date(), reason: 'errado' };

    const payment = await repoOver(new FakeFiadoDb(0), events).cancelPayment(
      3,
      cancel,
      DUE_EVENT,
    );

    expect(payment).toBeNull();
    expect(events.written).toEqual([]);
  });

  it('previsão de pagamento: muda o pedido e grava o passo', async () => {
    const db = new FakeFiadoDb();
    const events = new FakeOrderEventWriter();

    await repoOver(db, events).setDueDate(7, '2026-12-20', DUE_EVENT);

    expect(db.orderUpdates).toEqual([
      {
        where: { id: 7 },
        data: { fiadoDueDate: new Date('2026-12-20T00:00:00Z') },
      },
    ]);
    expect(events.written).toEqual([{ orderId: 7, event: DUE_EVENT }]);
  });
});
