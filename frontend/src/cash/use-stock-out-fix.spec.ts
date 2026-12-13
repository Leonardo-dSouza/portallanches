import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../api/api-client';
import { createStockApi } from '../api/stock-api';
import type { StockOutItem } from '../api/types';
import { FakeApiClient } from '../test-support/fake-api-client';
import { useStockOutFix } from './use-stock-out-fix';

const COCA: StockOutItem = {
  supplyId: 176,
  supplyName: 'Coca Cola 2l',
  available: '0',
  needed: '1',
};

/** O que a janela tenta de novo depois de corrigir o saldo (lançar o item ou salvar). */
class FakeRetry {
  calls = 0;
  failWith: Error | null = null;
  run = async () => {
    this.calls += 1;
    if (this.failWith) throw this.failWith;
  };
}

function renderFix() {
  const api = new FakeApiClient();
  const retry = new FakeRetry();
  const hook = renderHook(() => useStockOutFix(createStockApi(api), retry.run));
  return { ...hook, api, retry };
}

async function typeAndSubmit(
  result: ReturnType<typeof renderFix>['result'],
  typed: string,
) {
  act(() => result.current.edit(COCA.supplyId));
  act(() => result.current.type(typed));
  await act(async () => {
    await result.current.submit(COCA);
  });
}

describe('useStockOutFix', () => {
  it('grava o saldo contado, fecha a correção e tenta de novo', async () => {
    const { result, api, retry } = renderFix();
    await typeAndSubmit(result, '2,5');

    const posted = api.calls.find((call) => call.path === '/stock/counts');
    expect(posted?.body).toEqual({
      items: [{ supplyId: 176, status: 'COUNTED', quantity: '2.5' }],
    });
    expect(retry.calls).toBe(1);
    expect(result.current.editingId).toBeNull();
    expect(result.current.busy).toBe(false);
  });

  it('texto que não é número avisa com o valor e não grava', async () => {
    const { result, api, retry } = renderFix();
    await typeAndSubmit(result, 'dois');

    expect(result.current.error).toBe(
      'Quantidade inválida "dois": digite o número contado (ex.: 2 ou 2,5)',
    );
    expect(api.calls).toHaveLength(0);
    expect(retry.calls).toBe(0);
  });

  it('recusa ao tentar de novo aparece na janela; digitar limpa o aviso', async () => {
    const { result, retry } = renderFix();
    retry.failWith = new ApiError(409, 'Ainda sem estoque de Coca Cola 2l');
    await typeAndSubmit(result, '1');
    expect(result.current.error).toBe('Ainda sem estoque de Coca Cola 2l');

    act(() => result.current.type('2'));
    expect(result.current.error).toBeNull();
  });
});
