import { orderFixture } from '../test-support/order-fixture';
import { openDrawerAction, tabCountsOf } from './day-screen-parts';
import type { CashDay } from './use-cash-day';
import type { DrawerOpening } from './use-drawer-opening';

describe('tabCountsOf', () => {
  it('conta cada aba, sem o pedido cancelado', () => {
    const canceled = orderFixture({
      id: 2,
      canceledAt: '2026-09-22T23:50:00Z',
    });
    const day = {
      orders: [orderFixture(), canceled],
      expenses: [],
      staffConsumptions: [],
      fiadoDebtors: [],
    } as unknown as CashDay;
    expect(tabCountsOf(day)).toEqual({
      orders: 1,
      expenses: 0,
      staff: 0,
      fiado: 0,
    });
  });
});

describe('openDrawerAction', () => {
  const ask = () => undefined;
  const opening = (needsOpening: boolean, showDialog: boolean) =>
    ({ needsOpening, showDialog, ask }) as DrawerOpening;

  it('só enquanto falta abrir e a janela está fechada', () => {
    expect(openDrawerAction(opening(true, false))).toBe(ask);
    expect(openDrawerAction(opening(true, true))).toBeUndefined();
    expect(openDrawerAction(opening(false, false))).toBeUndefined();
  });
});
