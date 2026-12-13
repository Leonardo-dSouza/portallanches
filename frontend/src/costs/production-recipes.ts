import type { CostSupply, SupplyRecipe } from '../api/cost-types';

/**
 * As fichas na tela: as gravadas, trocadas pelas do rascunho, mais as novas ainda sem
 * ingrediente; as tiradas no rascunho somem. Uma ficha por insumo.
 *
 * @example resolveVisibleRecipes(sheet.recipes, changes.recipes, changes.removedRecipeSupplyIds, pending)
 */
export function resolveVisibleRecipes(
  baseRecipes: SupplyRecipe[],
  draftRecipes: SupplyRecipe[],
  removedIds: number[],
  pending: SupplyRecipe[],
): SupplyRecipe[] {
  const removedSet = new Set(removedIds);
  const map = new Map<number, SupplyRecipe>();
  for (const r of baseRecipes) {
    if (!removedSet.has(r.supplyId)) map.set(r.supplyId, r);
  }
  for (const r of draftRecipes) {
    if (!removedSet.has(r.supplyId)) map.set(r.supplyId, r);
  }
  for (const r of pending) {
    if (!map.has(r.supplyId) && !removedSet.has(r.supplyId)) {
      map.set(r.supplyId, r);
    }
  }
  return Array.from(map.values());
}

/**
 * Os insumos que podem ganhar ficha nova: nem já têm ficha nem são ingrediente de uma.
 *
 * @example eligibleSuppliesFor(sheet.supplies, visibleRecipes)
 */
export function eligibleSuppliesFor(
  supplies: CostSupply[],
  visibleRecipes: SupplyRecipe[],
): CostSupply[] {
  const recipeIds = new Set(visibleRecipes.map((r) => r.supplyId));
  const ingredientIds = new Set(
    visibleRecipes.flatMap((r) => r.items.map((i) => i.supplyId)),
  );
  return supplies.filter(
    (s) => !recipeIds.has(s.id) && !ingredientIds.has(s.id),
  );
}
