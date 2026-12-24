import { render, screen } from '@testing-library/react';
import { createCashApi } from '../api/cash-api';
import type { OrderEvent } from '../api/order-event-types';
import type { Order } from '../api/types';
import { FakeApiClient } from '../test-support/fake-api-client';
import { orderFixture } from '../test-support/order-fixture';
import { click } from '../test-support/render-cashier';
import { OrderStageContext, type OrderStage } from './order-stage-context';
import { OrderHistory } from './OrderHistory';
import { OrderStatusControl } from './OrderStatusControl';
import type { OrderActions } from './use-order-actions';

const NOW = new Date('2026-09-22T23:50:00Z');
const PREPARING = orderFixture({ type: 'DELIVERY' });
const OUT: Order = { ...PREPARING, status: 'OUT_FOR_DELIVERY' };

const IDLE: OrderActions = {
  error: null,
  isBusy: () => false,
  restore: () => undefined,
  advance: () => undefined,
  revert: () => undefined,
};

/** O quadro: diz quem deve dinheiro e guarda os acertos pedidos. */
class FakeBoardStage implements OrderStage {
  readonly wording = 'board';
  readonly settled: number[] = [];
  readonly canSettle = (order: Order) => order.status === 'OUT_FOR_DELIVERY';
  readonly settle = (order: Order) => void this.settled.push(order.id);
}

function renderControl(order: Order, stage?: OrderStage) {
  const control = (
    <OrderStatusControl order={order} actions={IDLE} locked={false} now={NOW} />
  );
  render(
    stage ? (
      <OrderStageContext.Provider value={stage}>
        {control}
      </OrderStageContext.Provider>
    ) : (
      control
    ),
  );
}

describe('OrderStatusControl nos dois layouts', () => {
  it('sem o contexto: "Marcar como Saiu" e nenhuma tecla de acerto', () => {
    renderControl(PREPARING);
    expect(
      screen.getByRole('button', { name: 'Marcar como Saiu' }),
    ).toBeInTheDocument();
    renderControl(OUT);
    expect(
      screen.queryByRole('button', { name: 'Motoboy acertou' }),
    ).toBeNull();
  });

  it('com o contexto do quadro: "Marcar como Despachado"', () => {
    renderControl(PREPARING, new FakeBoardStage());
    expect(
      screen.getByRole('button', { name: 'Marcar como Despachado' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Despachado')).toBeInTheDocument();
    expect(screen.queryByText('Saiu')).toBeNull();
  });

  it('em Saiu com Dinheiro, "Motoboy acertou"', async () => {
    const stage = new FakeBoardStage();
    renderControl(OUT, stage);
    await click('Motoboy acertou');
    expect(stage.settled).toEqual([OUT.id]);
  });
});

describe('OrderHistory nos dois layouts', () => {
  const STEP: OrderEvent = {
    id: 1,
    at: '2026-09-22T23:45:00Z',
    userRole: 'CAIXA',
    managerAuthorized: false,
    managerName: null,
    details: { kind: 'STATUS', from: 'PREPARING', to: 'OUT_FOR_DELIVERY' },
  };

  function historyIn(stage?: OrderStage) {
    const api = new FakeApiClient();
    api.orderEvents = { 1: [STEP] };
    const history = (
      <OrderHistory cash={createCashApi(api)} orderId={1} methods={[]} />
    );
    render(
      stage ? (
        <OrderStageContext.Provider value={stage}>
          {history}
        </OrderStageContext.Provider>
      ) : (
        history
      ),
    );
  }

  it('diz "Em preparo → Despachado" no quadro', async () => {
    historyIn(new FakeBoardStage());
    expect(
      await screen.findByText(/Em preparo → Despachado/),
    ).toBeInTheDocument();
  });

  it('e "→ Saiu" no antigo', async () => {
    historyIn();
    expect(await screen.findByText(/Em preparo → Saiu/)).toBeInTheDocument();
  });
});
