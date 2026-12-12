import { toMilli } from '../../common/quantity.js';
import type { RecipeBook, RecipeComponent } from './supply-consumption.js';

/** O que o cardápio diz de um produto: composição própria e, no combo, os itens. */
export type MenuRecipe = {
  id: number;
  components: readonly { supplyId: number; quantity: string }[];
  bundleItems: readonly { productId: number; quantity: number }[];
};

const ownComponents = (product: MenuRecipe): RecipeComponent[] =>
  product.components.map((component) => ({
    supplyId: component.supplyId,
    milli: toMilli(component.quantity),
  }));

function componentsOf(
  product: MenuRecipe,
  byId: ReadonlyMap<number, MenuRecipe>,
): RecipeComponent[] {
  const bundled = product.bundleItems.flatMap((item) => {
    const inner = byId.get(item.productId);
    if (!inner) return [];
    return ownComponents(inner).map((component) => ({
      supplyId: component.supplyId,
      milli: component.milli * item.quantity,
    }));
  });
  return [...ownComponents(product), ...bundled];
}

/**
 * Produto → composição em milésimos; o combo leva a composição dos itens vezes a quantidade de cada
 * um (como `products/bundle.ts`).
 *
 * @example recipeBookOf(snapshot.products).get(12) // [{ supplyId: 10, milli: 1000 }]
 */
export function recipeBookOf(products: readonly MenuRecipe[]): RecipeBook {
  const byId = new Map(products.map((product) => [product.id, product]));
  return new Map(
    products.map((product) => [product.id, componentsOf(product, byId)]),
  );
}
