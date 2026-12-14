import { act, renderHook } from '@testing-library/react';
import type { FormEvent } from 'react';
import { describe, expect, it } from 'vitest';
import type { StockApi } from '../api/stock-api';
import type { StockCountItem } from '../api/types';
import { stockItem } from '../test-support/render-stock-page';
import { useAdjustStock } from './use-adjust-stock';

/** O estoque atrás da janela: guarda as contagens e pode recusar a próxima. */
class FakeCountStock implements Pick<StockApi, 'saveCounts'> {
  saved: StockCountItem[][] = [];
  refusal: Error | null = null;
  saveCounts = async (items: StockCountItem[]) => {
    if (this.refusal) throw this.refusal;
    this.saved.push(items);
  };
}

const ITEM = stockItem(13, 'Coca Cola 2L', { quantity: '8' });
const submitEvent = { preventDefault: () => undefined } as FormEvent;

function renderAdjust(stock = new FakeCountStock()) {
  const done: string[] = [];
  const view = renderHook(() =>
    useAdjustStock(ITEM, stock, () => done.push('ok')),
  );
  return { ...view, stock, done };
}

describe('useAdjustStock', () => {
  it('mostra a diferença e grava o contado como COUNTED', async () => {
    const { result, stock, done } = renderAdjust();
    act(() => result.current.changeTyped('5'));
    expect(result.current.preview).toBe('No sistema 8 → 5 (−3)');
    await act(() => result.current.submit(submitEvent));
    expect(stock.saved).toEqual([
      [{ supplyId: 13, status: 'COUNTED', quantity: '5' }],
    ]);
    expect(done).toEqual(['ok']);
  });

  it('número inválido não grava e o erro some ao digitar de novo', async () => {
    const { result, stock } = renderAdjust();
    act(() => result.current.changeTyped('x'));
    expect(result.current.preview).toBeNull();
    await act(() => result.current.submit(submitEvent));
    expect(result.current.error).toBe(
      'Quantidade inválida "x": digite o número contado (ex.: 36 ou 2,5)',
    );
    expect(stock.saved).toEqual([]);
    act(() => result.current.changeTyped('3'));
    expect(result.current.error).toBeNull();
  });

  it('a recusa da API vira o erro e libera o botão', async () => {
    const stock = new FakeCountStock();
    stock.refusal = new Error('Insumo inativo');
    const { result, done } = renderAdjust(stock);
    act(() => result.current.changeTyped('2'));
    await act(() => result.current.submit(submitEvent));
    expect(result.current.error).toBe('Insumo inativo');
    expect(result.current.saving).toBe(false);
    expect(done).toEqual([]);
  });
});
