import { useState } from 'react';
import type { SupplyRecipe } from '../api/cost-types';
import { formatQuantity } from '../api/quantity';
import { parseValidQuantity } from './ingredient-items';

/**
 * O campo "Rende" da ficha: o texto fica como digitado; só um número positivo vai ao rascunho,
 * o resto marca o campo.
 *
 * @example const yieldInput = useRecipeYield(recipe, draft.setRecipe);
 */
export function useRecipeYield(
  recipe: SupplyRecipe,
  setRecipe: (recipe: SupplyRecipe) => void,
) {
  const [typed, setTyped] = useState(() =>
    formatQuantity(recipe.yieldQuantity),
  );
  const [invalid, setInvalid] = useState(false);
  const change = (value: string) => {
    setTyped(value);
    const valid = parseValidQuantity(value);
    setInvalid(!valid);
    if (valid) setRecipe({ ...recipe, yieldQuantity: valid });
  };
  return { typed, invalid, change };
}
