import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { createCashApi } from '../api/cash-api';
import type { FiadoPayment, FiadoStatement } from '../api/fiado-types';
import type { ClosingStatus, UserRole } from '../api/types';
import type { CashDay } from '../cash/use-cash-day';
import { FakeApiClient } from '../test-support/fake-api-client';
import { FakeAuth } from '../test-support/FakeAuth';
import { useFiadoTab } from './use-fiado-tab';

const NIGHT = '2026-09-22';

const MARIA: FiadoStatement = {
  customer: { id: 15, name: 'Maria', phone: null },
  openTotal: '47.00',
  openOrders: [],
  paidOrders: [],
  payments: [],
};

/** A tela do Caixa atrás da aba: conta as releituras do dia. */
class FakeCashierDay {
  reloads = 0;
  onChanged = () => {
    this.reloads += 1;
  };
}

const dayOf = (status: ClosingStatus) =>
  ({ closing: { status, businessDate: NIGHT } }) as CashDay;

const paidOn = (businessDate: string) => ({ businessDate }) as FiadoPayment;

function renderTab(role: UserRole = 'CAIXA', status: ClosingStatus = 'OPEN') {
  const api = new FakeApiClient();
  api.fiado.statements[15] = MARIA;
  const screen = new FakeCashierDay();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <FakeAuth role={role}>{children}</FakeAuth>
  );
  const cash = createCashApi(api);
  const day = dayOf(status);
  const hook = renderHook(() => useFiadoTab(cash, day, screen.onChanged), {
    wrapper,
  });
  return { ...hook, api, screen };
}

const statementReads = (api: FakeApiClient) =>
  api.lines.filter((line) => line === 'GET /fiado/customers/15').length;

describe('useFiadoTab', () => {
  it('escolher o cliente lê o extrato; cada passo relê o dia e o extrato', async () => {
    const { result, api, screen } = renderTab();
    act(() => result.current.selectCustomer(15));
    await waitFor(() =>
      expect(result.current.statement.statement).toEqual(MARIA),
    );
    act(() => result.current.changed());
    await waitFor(() => expect(statementReads(api)).toBe(2));
    expect(screen.reloads).toBe(1);
  });

  it('o caixa só estorna o recebimento da própria noite, com ela aberta', () => {
    const { result } = renderTab('CAIXA', 'OPEN');
    expect(result.current.actions.locked).toBe(false);
    expect(result.current.actions.canCancel(paidOn(NIGHT))).toBe(true);
    expect(result.current.actions.canCancel(paidOn('2026-09-21'))).toBe(false);
  });

  it('noite fechada trava receber e reagendar; o admin ainda estorna', () => {
    const { result } = renderTab('ADMIN', 'CLOSED');
    expect(result.current.actions.locked).toBe(true);
    expect(result.current.actions.canCancel(paidOn('2026-09-21'))).toBe(true);
  });

  it('as teclas do extrato abrem o pedido e o estorno', () => {
    const { result } = renderTab();
    const view = { orderId: 50 } as Parameters<
      typeof result.current.actions.onView
    >[0];
    act(() => result.current.actions.onView(view));
    act(() => result.current.actions.onCancelPayment(paidOn(NIGHT)));
    expect(result.current.viewing).toBe(view);
    expect(result.current.canceling).toEqual(paidOn(NIGHT));
  });
});
