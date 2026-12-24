import type { Order } from '../../api/types';
import { orderFixture } from '../../test-support/order-fixture';
import { boardColumns, boardCounts } from './board-columns';

const at = (minute: number) =>
  `2026-09-22T23:${String(minute).padStart(2, '0')}:00Z`;
const ids = (orders: Order[]) => orders.map((order) => order.id);
const delivery = (fields: Partial<Order>) =>
  orderFixture({ type: 'DELIVERY', ...fields });

describe('boardColumns', () => {
  it('entrega à esquerda; balcão e iFood juntos', () => {
    const columns = boardColumns([
      delivery({ id: 1 }),
      orderFixture({ id: 2 }),
      orderFixture({ id: 3, type: 'IFOOD' }),
    ]);
    expect(ids(columns.delivery)).toEqual([1]);
    expect(ids(columns.counter)).toEqual([2, 3]);
  });

  it('cancelado, importado, Saiu e Entregue ficam fora', () => {
    const columns = boardColumns([
      delivery({ id: 1, canceledAt: at(5) }),
      { ...orderFixture({ id: 2 }), type: null },
      delivery({ id: 3, status: 'OUT_FOR_DELIVERY' }),
      orderFixture({ id: 4, status: 'DELIVERED' }),
    ]);
    expect(columns).toEqual({ delivery: [], counter: [] });
  });

  it('o mais antigo em preparo primeiro; empate pelo id', () => {
    const { delivery: column } = boardColumns([
      delivery({ id: 9, statusChangedAt: at(10) }),
      delivery({ id: 5, statusChangedAt: at(10) }),
      delivery({ id: 7, statusChangedAt: at(2) }),
    ]);
    expect(ids(column)).toEqual([7, 5, 9]);
  });
});

describe('boardCounts', () => {
  it('Em preparo inclui os atrasados', () => {
    const now = new Date('2026-09-22T23:55:00Z');
    const limits = { slowMinutes: 30, lateMinutes: 50 };
    const orders = [
      delivery({ id: 1, statusChangedAt: at(1) }),
      orderFixture({ id: 2, statusChangedAt: at(20) }),
      orderFixture({ id: 3, statusChangedAt: at(1), canceledAt: at(2) }),
    ];
    expect(boardCounts(orders, now, limits)).toEqual({
      preparing: 2,
      late: 1,
    });
  });
});
