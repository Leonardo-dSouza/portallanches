import type { Order, PaymentPart } from '../../api/types';
import { FIADO_METHOD } from '../../test-support/fake-fiado';
import { orderFixture } from '../../test-support/order-fixture';
import { DINHEIRO, PIX } from '../../test-support/order-form-fixtures';
import { awaitsCourierCash, cashDueCents, receivablesOf } from './receivables';

const TON = { ...PIX, id: 3, name: 'Cartão Ton', isCardTerminal: true };
const METHODS = [DINHEIRO, PIX, TON, FIADO_METHOD];

const part = (paymentMethodId: number, amount: string): PaymentPart => ({
  paymentMethodId,
  paymentMode: null,
  amount,
});
const out = (fields: Partial<Order> = {}) =>
  orderFixture({
    type: 'DELIVERY',
    status: 'OUT_FOR_DELIVERY',
    paymentMethodId: DINHEIRO.id,
    amount: '100.00',
    ...fields,
  });
const open = (fields: Partial<Order> = {}) =>
  orderFixture({ paymentMethodId: null, status: 'DELIVERED', ...fields });

describe('receivablesOf: balcão', () => {
  it('conta A pagar entregue entra; em preparo fica à parte, fora do total', () => {
    const found = receivablesOf(
      [
        open({ id: 1, amount: '34.10' }),
        open({ id: 2, amount: '20.00', status: 'PREPARING' }),
        orderFixture({ id: 3, status: 'DELIVERED' }),
      ],
      METHODS,
    );
    expect(found.counter.map((o) => o.id)).toEqual([1]);
    expect(found.totalCents).toBe(3410);
    expect(found.preparing.orders.map((o) => o.id)).toEqual([2]);
    expect(found.preparing.cents).toBe(2000);
  });
});

describe('receivablesOf: motoboy', () => {
  const courierIds = (orders: Order[], methods = METHODS) =>
    receivablesOf(orders, methods).courier.map((c) => c.order.id);

  it('entrega em Saiu com Dinheiro entra', () => {
    expect(receivablesOf([out()], METHODS).courier).toEqual([
      { order: out(), cents: 10000, partial: false },
    ]);
  });

  it.each([
    ['prepaid', { prepaid: true }],
    ['Pix', { paymentMethodId: PIX.id }],
    ['maquininha', { paymentMethodId: TON.id }],
    ['fiado', { paymentMethodId: FIADO_METHOD.id }],
    ['já Entregue', { status: 'DELIVERED' }],
    ['ainda em preparo', { status: 'PREPARING' }],
    ['cancelada', { canceledAt: '2026-09-22T23:50:00Z' }],
  ] as [string, Partial<Order>][])('%s não entra', (_name, fields) => {
    expect(courierIds([out(fields)])).toEqual([]);
    expect(awaitsCourierCash(out(fields), METHODS)).toBe(false);
  });

  it('dividido 80 em Dinheiro + 20 em Pix: só os 80', () => {
    const split = out({
      paymentMethodId: PIX.id,
      paymentParts: [part(PIX.id, '20.00'), part(DINHEIRO.id, '80.00')],
    });
    const { courier, totalCents } = receivablesOf([split], METHODS);
    expect(courier).toEqual([{ order: split, cents: 8000, partial: true }]);
    expect(totalCents).toBe(8000);
  });

  it('dividido sem Dinheiro não entra', () => {
    const paymentParts = [part(PIX.id, '20.00'), part(TON.id, '80.00')];
    const split = out({ paymentMethodId: PIX.id, paymentParts });
    expect(courierIds([split])).toEqual([]);
  });

  it('forma desativada mas usada no pedido continua contando', () => {
    const methods = [{ ...DINHEIRO, active: false }, PIX];
    expect(courierIds([out()], methods)).toEqual([1]);
  });

  it('forma que não existe mais na lista: não entra e não quebra', () => {
    expect(courierIds([out({ paymentMethodId: 99 })])).toEqual([]);
  });
});

describe('receivablesOf: ordem e total', () => {
  it('o mais antigo primeiro; total = balcão + motoboy', () => {
    const found = receivablesOf(
      [
        open({
          id: 1,
          amount: '10.00',
          statusChangedAt: '2026-09-22T23:30:00Z',
        }),
        open({
          id: 2,
          amount: '5.50',
          statusChangedAt: '2026-09-22T23:10:00Z',
        }),
        out({ id: 3, amount: '40.00' }),
        open({ id: 4, amount: '99.00', canceledAt: '2026-09-22T23:40:00Z' }),
      ],
      METHODS,
    );
    expect(found.counter.map((o) => o.id)).toEqual([2, 1]);
    expect(found.totalCents).toBe(5550);
  });
});

describe('cashDueCents', () => {
  it('balcão em Dinheiro não tem acerto', () => {
    const counter = orderFixture({ paymentMethodId: DINHEIRO.id });
    expect(cashDueCents(counter, METHODS)).toBe(0);
  });
});
