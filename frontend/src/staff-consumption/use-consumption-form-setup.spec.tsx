import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createCashApi } from '../api/cash-api';
import type { StaffConsumption } from '../api/staff-consumption-types';
import type { CashDay } from '../cash/use-cash-day';
import { FakeApiClient } from '../test-support/fake-api-client';
import { CONSUMED_AT } from '../test-support/fake-staff-consumptions';
import { storedItem, storedLine } from '../test-support/order-menu';
import { useConsumptionFormSetup } from './use-consumption-form-setup';

const BIANCA: StaffConsumption = {
  id: 40,
  closingId: 10,
  createdById: 2,
  createdAt: CONSUMED_AT,
  consumerName: 'Bianca',
  items: [storedItem(storedLine('X Salada', 'Tradicional', 1, '17.80'))],
};

const DAY = { menu: [], consumerNames: [] } as Partial<CashDay> as CashDay;

/** A aba Consumo atrás do formulário: conta as releituras depois de salvar. */
class FakeConsumptionTab {
  saves = 0;
  onSaved = () => {
    this.saves += 1;
  };
}

function renderSetup(editing: StaffConsumption | null = null) {
  const api = new FakeApiClient();
  const cash = createCashApi(api);
  const tab = new FakeConsumptionTab();
  const hook = renderHook(() =>
    useConsumptionFormSetup({ cash, day: DAY, editing, onSaved: tab.onSaved }),
  );
  return { ...hook, api, tab };
}

describe('useConsumptionFormSetup', () => {
  afterEach(() => localStorage.clear());

  it('a edição abre com o "Para quem" e as linhas salvas', () => {
    const { result } = renderSetup(BIANCA);
    expect(result.current.form.consumerName).toBe('Bianca');
    expect(result.current.form.savedLines).toHaveLength(1);
  });

  it('o "Imprimir ao salvar" liga e desliga neste PC', () => {
    const { result } = renderSetup();
    expect(result.current.autoPrint).toBe(false);
    act(() => result.current.setAutoPrint(true));
    expect(result.current.autoPrint).toBe(true);
  });

  it('sem "Para quem" não grava: o erro fica no formulário', async () => {
    const { result, api, tab } = renderSetup();
    await act(() => result.current.form.submit());
    expect(result.current.form.error).toBe(
      'Diga para quem é o consumo (ex.: Motoboy, Equipe)',
    );
    expect(api.lines).not.toContain('POST /staff-consumptions');
    expect(tab.saves).toBe(0);
  });
});
