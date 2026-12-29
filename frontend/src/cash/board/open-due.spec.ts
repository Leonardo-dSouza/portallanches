import type { FiadoDueOrder } from '../../api/fiado-types';
import { orderFixture } from '../../test-support/order-fixture';
import { openDueSummary } from './open-due';

const account = (id: number, amount: string, canceled = false) =>
  orderFixture({
    id,
    amount,
    paymentMethodId: null,
    canceledAt: canceled ? '2026-09-22T22:24:00Z' : null,
  });

const partlyPaid: FiadoDueOrder = {
  orderId: 900,
  dayNumber: 7,
  businessDate: '2026-09-18',
  type: 'COUNTER',
  amount: '46.00',
  paidTotal: '20.00',
  remaining: '26.00',
  dueDate: '2026-09-22',
  customerId: 9,
  customerName: 'Nivaldo',
  customerPhone: null,
};

describe('openDueSummary', () => {
  it('soma as contas do balcão e só o que falta do fiado', () => {
    const orders = [account(1, '10.00'), account(2, '5.50')];
    expect(openDueSummary(orders, [partlyPaid])).toEqual({
      count: 3,
      total: '41.50',
    });
  });

  it('cancelado não conta', () => {
    expect(openDueSummary([account(1, '10.00', true)], [])).toEqual({
      count: 0,
      total: '0.00',
    });
  });
});
