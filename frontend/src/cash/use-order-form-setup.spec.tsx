import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiContext } from '../api/api-context';
import { createCashApi } from '../api/cash-api';
import { PrinterContext } from '../print/printer-context';
import { FakeApiClient } from '../test-support/fake-api-client';
import { FakeMediaQueryList } from '../test-support/fake-media-query';
import { FakeReceiptPrinter } from '../test-support/fake-receipt-printer';
import { postedBodies } from '../test-support/render-cashier';
import type { MenuItem } from './menu-lookup';
import type { CashDay } from './use-cash-day';
import {
  useOrderFormSetup,
  type OrderFormSetupInput,
} from './use-order-form-setup';

const ITEM: MenuItem = {
  id: 1,
  name: 'X Salada',
  menuNumber: 9,
  categoryId: 1,
  categoryName: 'Tradicional',
  addonCategoryId: null,
  choiceCategoryId: null,
  sortOrder: 0,
  salePrice: '17.80',
  ifoodPrice: null,
  stockLeft: null,
  stockSupplies: [],
  removables: [],
  bundleItems: [],
};

function dayOf(api: FakeApiClient): CashDay {
  return {
    closing: {
      id: 10,
      businessDate: '2026-09-22',
      status: 'OPEN',
      openingCash: '30.00',
    },
    paymentMethods: api.paymentMethods,
    zones: api.zones,
    expenseTypes: [],
    orders: [],
    expenses: [],
    menu: [ITEM],
    staffConsumptions: [],
    consumerNames: [],
    fiadoDebtors: [],
    fiadoSettled: [],
    fiadoDue: [],
  };
}

/** O card da lista de pedidos: só registra quantas vezes o celular rolou até ele. */
class FakeOrderListCard {
  scrolls = 0;
  readonly element = document.createElement('section');

  constructor() {
    this.element.scrollIntoView = () => {
      this.scrolls += 1;
    };
  }
}

function renderSetup(isPhone: boolean) {
  const api = new FakeApiClient();
  const card = new FakeOrderListCard();
  const input: OrderFormSetupInput = {
    cash: createCashApi(api),
    day: dayOf(api),
    editing: null,
    onSaved: vi.fn(),
    orderListRef: { current: card.element },
    matchMediaFn: (query) => new FakeMediaQueryList(query, isPhone),
  };
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ApiContext.Provider value={api}>
      <PrinterContext.Provider value={new FakeReceiptPrinter()}>
        {children}
      </PrinterContext.Provider>
    </ApiContext.Provider>
  );
  const hook = renderHook(() => useOrderFormSetup(input), { wrapper });
  return { ...hook, api, card, input };
}

async function savePixOrder(setup: ReturnType<typeof renderSetup>) {
  act(() => {
    setup.result.current.form.items.pick(ITEM);
    setup.result.current.form.setField('paymentMethodId', '1');
  });
  await act(async () => {
    await setup.result.current.form.submit();
  });
}

describe('useOrderFormSetup', () => {
  afterEach(() => vi.restoreAllMocks());

  it('no PC, salvar só avisa a tela, sem rolar até a lista', async () => {
    const setup = renderSetup(false);
    expect(setup.result.current.isPhone).toBe(false);

    await savePixOrder(setup);

    expect(postedBodies(setup.api, '/orders')).toHaveLength(1);
    expect(setup.input.onSaved).toHaveBeenCalledTimes(1);
    expect(setup.card.scrolls).toBe(0);
  });

  it('no celular, salvar volta ao cardápio e rola até a lista de pedidos', async () => {
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((frame) => {
      frame(0);
      return 0;
    });
    const setup = renderSetup(true);
    act(() => setup.result.current.phoneStep.goToClose());
    expect(setup.result.current.phoneStep.step).toBe('close');

    await savePixOrder(setup);

    expect(setup.result.current.phoneStep.step).toBe('build');
    expect(setup.input.onSaved).toHaveBeenCalledTimes(1);
    expect(setup.card.scrolls).toBe(1);
  });

  it('o "Limpar tudo" pede dois toques e esvazia a comanda', () => {
    const setup = renderSetup(false);
    act(() => setup.result.current.form.items.pick(ITEM));
    expect(setup.result.current.form.items.lines).toHaveLength(1);

    act(() => setup.result.current.clear.press());
    expect(setup.result.current.form.items.lines).toHaveLength(1);
    act(() => setup.result.current.clear.press());

    expect(setup.result.current.form.items.lines).toHaveLength(0);
  });
});
