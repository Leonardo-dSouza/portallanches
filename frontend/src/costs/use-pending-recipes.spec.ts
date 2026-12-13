import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { SupplyRecipe } from '../api/cost-types';
import { usePendingRecipes } from './use-pending-recipes';

/** O rascunho de custos: guarda as fichas recebidas e as tiradas. */
class FakeRecipeDraft {
  set: SupplyRecipe[] = [];
  removed: number[] = [];
  setRecipe = (recipe: SupplyRecipe) => {
    this.set.push(recipe);
  };
  removeRecipe = (supplyId: number) => {
    this.removed.push(supplyId);
  };
}

function renderPending() {
  const draft = new FakeRecipeDraft();
  const hook = renderHook(() => usePendingRecipes(draft));
  return { ...hook, draft };
}

describe('usePendingRecipes', () => {
  it('ficha nova fica só na tela e muda ali enquanto não tem ingrediente', () => {
    const { result, draft } = renderPending();
    act(() => result.current.start(7));
    expect(result.current.pending).toEqual([
      { supplyId: 7, yieldQuantity: '1', items: [] },
    ]);

    act(() =>
      result.current.cardDraft.setRecipe({
        supplyId: 7,
        yieldQuantity: '20',
        items: [],
      }),
    );
    expect(result.current.pending[0].yieldQuantity).toBe('20');
    expect(draft.set).toHaveLength(0);
  });

  it('com o primeiro ingrediente, a ficha sai da tela e vai ao rascunho', () => {
    const { result, draft } = renderPending();
    act(() => result.current.start(7));
    const filled = {
      supplyId: 7,
      yieldQuantity: '1',
      items: [{ supplyId: 1, quantity: '2' }],
    };
    act(() => result.current.cardDraft.setRecipe(filled));
    expect(result.current.pending).toEqual([]);
    expect(draft.set).toEqual([filled]);
  });

  it('tirar a ficha some da tela e avisa o rascunho', () => {
    const { result, draft } = renderPending();
    act(() => result.current.start(7));
    act(() => result.current.cardDraft.removeRecipe(7));
    expect(result.current.pending).toEqual([]);
    expect(draft.removed).toEqual([7]);
  });
});
