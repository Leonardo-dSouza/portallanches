import {
  COUNTER_DELIVERY,
  editContextOf,
  orderDataOf,
  type PricedOrder,
} from './order-assembly.js';
import { COUNTER } from './order-fakes.fixture.js';
import { parseOrderInput } from './order-input.js';

const priced: PricedOrder = {
  amount: '35.60',
  items: [],
  delivery: COUNTER_DELIVERY,
  status: 'PREPARING',
};

describe('orderDataOf', () => {
  it('junta o corpo, a forma conferida e o que o preço resolveu', () => {
    const input = parseOrderInput(COUNTER);
    const data = orderDataOf(
      input,
      { input, method: null, commission: null },
      priced,
    );
    expect(data).toMatchObject({
      amount: '35.60',
      type: 'COUNTER',
      paymentMethodId: 1,
      status: 'PREPARING',
      ifoodCommissionPercent: null,
      deliveryFee: '0.00',
    });
  });

  it('no iFood a forma e a comissão vêm da forma conferida, não do corpo', () => {
    const input = parseOrderInput(COUNTER);
    const paidInput = { ...input, type: 'IFOOD' as const, paymentMethodId: 7 };
    const data = orderDataOf(
      input,
      { input: paidInput, method: null, commission: '12.00' },
      priced,
    );
    expect(data).toMatchObject({
      type: 'IFOOD',
      paymentMethodId: 7,
      ifoodCommissionPercent: '12.00',
    });
  });
});

describe('editContextOf', () => {
  it('guarda o que o pedido tem da época e acerta o status para o tipo novo', () => {
    const order = {
      status: 'DELIVERED' as const,
      items: [],
      deliveryCode: 'A7',
      type: 'DELIVERY' as const,
      ifoodCommissionPercent: null,
    };
    const context = editContextOf(order, '2026-12-13', 'DELIVERY');
    expect(context).toMatchObject({
      businessDate: '2026-12-13',
      status: 'DELIVERED',
      previous: [],
      previousCode: 'A7',
      before: order,
    });
  });
});
