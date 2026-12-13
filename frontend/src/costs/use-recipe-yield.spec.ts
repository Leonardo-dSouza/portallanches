import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { SupplyRecipe } from '../api/cost-types';
import { useRecipeYield } from './use-recipe-yield';

const RECIPE: SupplyRecipe = { supplyId: 2, yieldQuantity: '10', items: [] };

/** O rascunho de custos: guarda cada ficha que o campo manda. */
class FakeRecipeDraft {
  sent: SupplyRecipe[] = [];
  setRecipe = (recipe: SupplyRecipe) => {
    this.sent.push(recipe);
  };
}

describe('useRecipeYield', () => {
  it('começa com o rendimento da ficha e manda o número válido ao rascunho', () => {
    const draft = new FakeRecipeDraft();
    const { result } = renderHook(() =>
      useRecipeYield(RECIPE, draft.setRecipe),
    );
    expect(result.current.typed).toBe('10');

    act(() => result.current.change('12,5'));
    expect(result.current.typed).toBe('12,5');
    expect(result.current.invalid).toBe(false);
    expect(draft.sent).toEqual([{ ...RECIPE, yieldQuantity: '12.5' }]);
  });

  it('zero ou texto marcam o campo e não mexem no rascunho', () => {
    const draft = new FakeRecipeDraft();
    const { result } = renderHook(() =>
      useRecipeYield(RECIPE, draft.setRecipe),
    );
    act(() => result.current.change('0'));
    expect(result.current.invalid).toBe(true);
    act(() => result.current.change('dez'));
    expect(result.current.typed).toBe('dez');
    expect(draft.sent).toHaveLength(0);
  });
});
