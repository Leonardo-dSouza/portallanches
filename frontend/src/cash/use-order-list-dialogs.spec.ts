import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Order } from '../api/types';
import { orderFixture } from '../test-support/order-fixture';
import type { CashDay } from './use-cash-day';
import {
  useOrderListDialogs,
  type OrderListParent,
} from './use-order-list-dialogs';

/** A tela do Caixa: guarda o que a lista pediu (acrescentar, editar, recarregar). */
class FakeCashScreen implements OrderListParent {
  added: number[] = [];
  edited: number[] = [];
  reloads = 0;
  onAdd = (order: Order) => this.added.push(order.id);
  onEdit = (order: Order) => this.edited.push(order.id);
  onChanged = () => {
    this.reloads += 1;
  };
}

const dayWith = (orders: Order[]) => ({ orders }) as CashDay;

function renderDialogs(orders: Order[]) {
  const screen = new FakeCashScreen();
  const hook = renderHook(({ day }) => useOrderListDialogs(day, screen), {
    initialProps: { day: dayWith(orders) },
  });
  return { ...hook, screen };
}

describe('useOrderListDialogs', () => {
  it('o pop-up segue o pedido pelo id: a lista recarregada mostra o status novo', () => {
    const first = orderFixture({ id: 1 });
    const { result, rerender } = renderDialogs([first]);
    act(() => result.current.setViewing(first));

    rerender({ day: dayWith([{ ...first, status: 'DELIVERED' }]) });

    expect(result.current.viewing?.status).toBe('DELIVERED');
  });

  it('as teclas do pop-up fecham o pop-up antes de seguir', () => {
    const order = orderFixture({ id: 7 });
    const { result, screen } = renderDialogs([order]);
    act(() => result.current.setViewing(order));
    act(() => result.current.fromDetails.edit(order));
    expect(result.current.viewing).toBeNull();
    expect(screen.edited).toEqual([7]);

    act(() => result.current.setViewing(order));
    act(() => result.current.fromDetails.cancel(order));
    expect(result.current.viewing).toBeNull();
    expect(result.current.canceling).toBe(order);

    act(() => result.current.fromDetails.add(order));
    expect(screen.added).toEqual([7]);
  });

  it('cancelado ou recebido fecha a janela e recarrega o dia', () => {
    const order = orderFixture({ id: 3 });
    const { result, screen } = renderDialogs([order]);
    act(() => result.current.fromDetails.receiveOpen(order));
    expect(result.current.receivingOpen).toBe(order);

    act(() => result.current.receivedOpen());
    act(() => result.current.setCanceling(order));
    act(() => result.current.canceled());

    expect(result.current.receivingOpen).toBeNull();
    expect(result.current.canceling).toBeNull();
    expect(screen.reloads).toBe(2);
  });
});
