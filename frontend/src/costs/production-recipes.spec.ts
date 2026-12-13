import { describe, expect, it } from 'vitest';
import type { SupplyRecipe } from '../api/cost-types';
import { costTabSheet } from '../test-support/cost-tab-fixture';
import {
  eligibleSuppliesFor,
  resolveVisibleRecipes,
} from './production-recipes';

const recipe = (
  supplyId: number,
  yieldQuantity = '1',
  ingredientIds: number[] = [],
): SupplyRecipe => ({
  supplyId,
  yieldQuantity,
  items: ingredientIds.map((id) => ({ supplyId: id, quantity: '1' })),
});

describe('resolveVisibleRecipes', () => {
  it('a do rascunho troca a gravada; a nova sem ingrediente entra no fim', () => {
    const visible = resolveVisibleRecipes(
      [recipe(3, '10')],
      [recipe(3, '12')],
      [],
      [recipe(4)],
    );
    expect(visible).toEqual([recipe(3, '12'), recipe(4)]);
  });

  it('a tirada no rascunho some, venha de onde vier', () => {
    expect(
      resolveVisibleRecipes([recipe(3)], [recipe(3, '2')], [3], [recipe(3)]),
    ).toEqual([]);
  });

  it('a nova não passa por cima de uma que já existe', () => {
    expect(
      resolveVisibleRecipes([recipe(3, '10')], [], [], [recipe(3)]),
    ).toEqual([recipe(3, '10')]);
  });
});

describe('eligibleSuppliesFor', () => {
  it('tira os insumos que já têm ficha e os que são ingrediente de uma', () => {
    const supplies = costTabSheet().snapshot.supplies;
    const ids = eligibleSuppliesFor(supplies, [recipe(3, '1', [1])]).map(
      (s) => s.id,
    );
    expect(ids).toEqual([2, 4]);
  });
});
