import { orderFixture } from '../../test-support/order-fixture';
import { orderContent } from './order-content';

const order = orderFixture({ id: 8, amount: '34.10', status: 'PREPARING' });

describe('orderContent', () => {
  it('andar de etapa não conta como mudança', () => {
    const later = '2026-09-22T23:59:00Z';
    const moved = { ...order, status: 'DELIVERED', statusChangedAt: later };
    expect(orderContent(moved as typeof order)).toBe(orderContent(order));
  });

  it('valor, forma de pagamento ou cancelamento contam', () => {
    for (const change of [
      { amount: '40.00' },
      { paymentMethodId: 99 },
      { canceledAt: '2026-09-22T23:59:00Z' },
    ])
      expect(orderContent({ ...order, ...change })).not.toBe(
        orderContent(order),
      );
  });
});
