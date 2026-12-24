import { ConflictException, ForbiddenException } from '@nestjs/common';
import {
  build,
  CAIXA,
  DELIVERY,
  EVENING,
  TWO_X_SALADA,
} from './order-fakes.fixture.js';

const OUT = { from: 'OUT_FOR_DELIVERY' };
const PREPARING = { from: 'PREPARING' };
/** Dinheiro nos fakes (`FakeOrderCatalog`). */
const CASH = 2;

const IN_CASH = { ...DELIVERY, paymentMethodId: CASH };
/** 2 X Salada (35,60) + taxa de 3,00. */
const splitWith = (first: number, second: number) => ({
  items: TWO_X_SALADA,
  type: 'DELIVERY',
  customerId: 5,
  paymentParts: [
    { paymentMethodId: first, amount: '30.00' },
    { paymentMethodId: second, amount: '8.60' },
  ],
});

/** Uma entrega já despachada, pronta para o acerto. */
async function dispatched(body: object, now: Date = EVENING) {
  const fakes = build(now);
  const { id } = await fakes.service.create(CAIXA, body);
  await fakes.statuses.advance(CAIXA, id, PREPARING);
  return { ...fakes, id };
}

describe('OrderCashSettlementService', () => {
  it('entrega em Dinheiro sem a marca Pago vai de Saiu para Entregue e grava o evento de status', async () => {
    const later = new Date('2026-09-22T23:40:00Z');
    const { settlements, orders, id } = await dispatched(IN_CASH, later);
    const settled = await settlements.settle(CAIXA, id, OUT);
    expect(settled).toMatchObject({
      status: 'DELIVERED',
      statusChangedAt: later,
    });
    expect(orders.events.at(-1)).toMatchObject({
      userId: CAIXA.id,
      details: { kind: 'STATUS', from: 'OUT_FOR_DELIVERY', to: 'DELIVERED' },
    });
  });

  it('dividido com parte em Dinheiro também', async () => {
    const { settlements, id } = await dispatched(splitWith(1, CASH));
    const settled = await settlements.settle(CAIXA, id, OUT);
    expect(settled.status).toBe('DELIVERED');
  });

  it.each([
    ['Pix', DELIVERY],
    ['maquininha', { ...DELIVERY, paymentMethodId: 3, paymentMode: 'DEBIT' }],
    ['Dinheiro com prepaid', { ...IN_CASH, prepaid: true }],
    ['dividido sem Dinheiro', splitWith(1, 1)],
    ['fiado', { ...DELIVERY, paymentMethodId: 4 }],
  ])('%s: 409 e nada muda', async (_name, body) => {
    const { settlements, orders, id } = await dispatched(body);
    const events = orders.events.length;
    await expect(settlements.settle(CAIXA, id, OUT)).rejects.toThrow(
      new ConflictException(
        'Pedido #1 não tem dinheiro a acertar com o motoboy: esperado entrega em Saiu, com Dinheiro e sem a marca Pago',
      ),
    );
    expect(orders.records[0].status).toBe('OUT_FOR_DELIVERY');
    expect(orders.events).toHaveLength(events);
  });

  it('entrega ainda em preparo: 409 com o status atual', async () => {
    const { service, settlements } = build();
    const { id } = await service.create(CAIXA, IN_CASH);
    await expect(settlements.settle(CAIXA, id, OUT)).rejects.toThrow(
      /#1 já está em PREPARING, não em OUT_FOR_DELIVERY/,
    );
    await expect(settlements.settle(CAIXA, id, PREPARING)).rejects.toThrow(
      ConflictException,
    );
  });

  it.each(['COUNTER', 'IFOOD'] as const)(
    'balcão e iFood: 409 (%s, mesmo com Dinheiro)',
    async (type) => {
      const { settlements, orders, id } = await dispatched(IN_CASH);
      orders.records[0].type = type;
      await expect(settlements.settle(CAIXA, id, OUT)).rejects.toThrow(
        /#1 não tem dinheiro a acertar/,
      );
    },
  );

  it('dois acertos seguidos: o segundo dá 409', async () => {
    const { settlements, id } = await dispatched(IN_CASH);
    await settlements.settle(CAIXA, id, OUT);
    await expect(settlements.settle(CAIXA, id, OUT)).rejects.toThrow(
      /#1 já está em DELIVERED, não em OUT_FOR_DELIVERY/,
    );
  });

  it('cancelado e noite fechada: recusa como o avançar', async () => {
    const canceled = await dispatched(IN_CASH);
    canceled.orders.records[0].canceledAt = EVENING;
    await expect(
      canceled.settlements.settle(CAIXA, canceled.id, OUT),
    ).rejects.toThrow(/#1 está cancelado/);
    const closed = await dispatched(IN_CASH);
    closed.closings.today = { ...closed.closings.today, status: 'CLOSED' };
    await expect(
      closed.settlements.settle(CAIXA, closed.id, OUT),
    ).rejects.toThrow(ForbiddenException);
  });

  it('valor, forma e partes não mudam; "voltar um passo" devolve para Saiu', async () => {
    const { settlements, statuses, orders, id } = await dispatched(
      splitWith(1, CASH),
    );
    const { amount, paymentMethodId, paymentParts } = orders.records[0];
    const before = structuredClone({ amount, paymentMethodId, paymentParts });
    const settled = await settlements.settle(CAIXA, id, OUT);
    expect(settled).toMatchObject(before);
    const back = await statuses.revert(CAIXA, id, { from: 'DELIVERED' });
    expect(back.status).toBe('OUT_FOR_DELIVERY');
  });
});
