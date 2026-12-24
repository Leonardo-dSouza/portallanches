import { act, renderHook, waitFor } from '@testing-library/react';
import { createCashApi } from '../../api/cash-api';
import type { Order } from '../../api/types';
import { FakeApiClient } from '../../test-support/fake-api-client';
import { orderFixture } from '../../test-support/order-fixture';
import { useBoardActions } from './use-board-actions';

const CASH_ID = 1;

/** A tela do quadro: conta quantas vezes o dia foi recarregado. */
class FakeBoardDay {
  reloads = 0;
  readonly onChanged = () => {
    this.reloads += 1;
  };
}

function renderActions(orders: Order[]) {
  const api = new FakeApiClient();
  api.orders = orders;
  api.paymentMethods = api.paymentMethods.map((method) => ({
    ...method,
    isCash: method.id === CASH_ID,
  }));
  const day = new FakeBoardDay();
  const cash = createCashApi(api);
  const hook = renderHook(() => useBoardActions(cash, day.onChanged));
  const statusOf = (id: number) => api.orders.find((o) => o.id === id)?.status;
  const sent = () => api.calls.filter((call) => call.method === 'POST');
  return { api, day, statusOf, sent, actions: hook.result };
}

const DELIVERY = orderFixture({ id: 6, dayNumber: 6, type: 'DELIVERY' });
const COUNTER = orderFixture({ id: 8, dayNumber: 8 });
const ON_THE_ROAD = orderFixture({
  id: 4,
  dayNumber: 4,
  type: 'DELIVERY',
  status: 'OUT_FOR_DELIVERY',
  paymentMethodId: CASH_ID,
});

describe('useBoardActions', () => {
  it.each([
    ['despachado', DELIVERY, 'advance'],
    ['entregue', COUNTER, 'advance'],
    ['acertado', ON_THE_ROAD, 'settle'],
  ] as const)(
    '%s: dá o passo e lastStep diz qual',
    async (text, order, key) => {
      const { actions, day, statusOf } = renderActions([order]);
      act(() => actions.current[key](order));
      await waitFor(() =>
        expect(actions.current.lastStep).toEqual({
          dayNumber: order.dayNumber,
          text,
        }),
      );
      expect(statusOf(order.id)).not.toBe(order.status);
      expect(day.reloads).toBe(1);
    },
  );

  it('desfazer volta um passo a partir do status novo e some', async () => {
    const { actions, sent, statusOf } = renderActions([DELIVERY]);
    act(() => actions.current.advance(DELIVERY));
    await waitFor(() => expect(actions.current.lastStep).not.toBeNull());
    act(() => actions.current.undo());
    await waitFor(() => expect(statusOf(6)).toBe('PREPARING'));
    expect(actions.current.lastStep).toBeNull();
    expect(sent().at(-1)).toMatchObject({
      path: '/orders/6/status/previous',
      body: { from: 'OUT_FOR_DELIVERY' },
    });
  });

  it('desfazer o acerto devolve a entrega para a rua', async () => {
    const { actions, statusOf } = renderActions([ON_THE_ROAD]);
    act(() => actions.current.settle(ON_THE_ROAD));
    await waitFor(() => expect(statusOf(4)).toBe('DELIVERED'));
    await waitFor(() => expect(actions.current.lastStep).not.toBeNull());
    act(() => actions.current.undo());
    await waitFor(() => expect(statusOf(4)).toBe('OUT_FOR_DELIVERY'));
  });

  it('uma ação nova troca o Desfazer pelo pedido dela', async () => {
    const { actions } = renderActions([DELIVERY, COUNTER]);
    act(() => actions.current.advance(DELIVERY));
    await waitFor(() => expect(actions.current.lastStep?.dayNumber).toBe(6));
    act(() => actions.current.advance(COUNTER));
    await waitFor(() =>
      expect(actions.current.lastStep).toEqual({
        dayNumber: 8,
        text: 'entregue',
      }),
    );
  });

  it('clique duplo manda uma chamada só', async () => {
    const { actions, sent } = renderActions([DELIVERY]);
    act(() => actions.current.advance(DELIVERY));
    act(() => actions.current.advance(DELIVERY));
    await waitFor(() => expect(actions.current.lastStep).not.toBeNull());
    expect(sent()).toHaveLength(1);
  });

  it('409 (outro aparelho clicou antes) vira erro, recarrega o dia e não deixa Desfazer', async () => {
    const moved: Order = { ...DELIVERY, status: 'OUT_FOR_DELIVERY' };
    const { actions, day, statusOf } = renderActions([moved]);
    act(() => actions.current.advance(DELIVERY));
    await waitFor(() =>
      expect(actions.current.error).toMatch(/#6 já está em OUT_FOR_DELIVERY/),
    );
    expect(day.reloads).toBe(1);
    expect(statusOf(6)).toBe('OUT_FOR_DELIVERY');
    expect(actions.current.lastStep).toBeNull();
  });

  it('a API recusa o acerto de quem não tem Dinheiro', async () => {
    const paid = { ...ON_THE_ROAD, prepaid: true };
    const { actions } = renderActions([paid]);
    act(() => actions.current.settle(paid));
    await waitFor(() =>
      expect(actions.current.error).toMatch(/#4 não tem dinheiro a acertar/),
    );
    expect(actions.current.lastStep).toBeNull();
  });
});
