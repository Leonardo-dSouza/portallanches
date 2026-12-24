import { sellableMenu } from '../line-choice';
import { categoriesOf } from '../menu-grid';
import type { MenuItem } from '../menu-lookup';

/**
 * As categorias da coluna da esquerda, na ordem de Cadastros. Pão e Adicionais entram pela linha do
 * lanche: ficam de fora pela ligação entre as categorias, não pelo nome.
 *
 * @example orderCategories(menu) // ['Tradicional', 'Artesanal', 'Refrigerantes']
 */
export function orderCategories(menu: MenuItem[]): string[] {
  const addonCategories = new Set(menu.map((item) => item.addonCategoryId));
  return categoriesOf(
    sellableMenu(menu).filter((item) => !addonCategories.has(item.categoryId)),
  );
}
