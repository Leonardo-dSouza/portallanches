import { useState } from 'react';
import type { SupplyRecipe } from '../api/cost-types';
import type { CostDraft } from './use-cost-draft';

type RecipeDraft = Pick<CostDraft, 'setRecipe' | 'removeRecipe'>;

/**
 * Fichas novas ainda sem ingrediente: ficam só na tela; o rascunho recebe a ficha quando ela
 * ganha o primeiro ingrediente.
 *
 * @example const recipes = usePendingRecipes(draft); recipes.start(supplyId);
 */
export function usePendingRecipes(draft: RecipeDraft) {
  const [pending, setPending] = useState<SupplyRecipe[]>([]);
  const without = (supplyId: number) =>
    setPending((prev) => prev.filter((p) => p.supplyId !== supplyId));
  const start = (supplyId: number) =>
    setPending((prev) => [
      ...prev,
      { supplyId, yieldQuantity: '1', items: [] },
    ]);
  const setRecipe = (recipe: SupplyRecipe) => {
    if (recipe.items.length > 0) {
      without(recipe.supplyId);
      return draft.setRecipe(recipe);
    }
    setPending((prev) =>
      prev.map((p) => (p.supplyId === recipe.supplyId ? recipe : p)),
    );
  };
  const removeRecipe = (supplyId: number) => {
    without(supplyId);
    draft.removeRecipe(supplyId);
  };
  const cardDraft: RecipeDraft = { setRecipe, removeRecipe };
  return { pending, start, cardDraft };
}
