import { BREAD_MENU, COCA, X_SALADA } from '../../test-support/order-menu';
import { orderCategories } from './new-order-menu';

describe('orderCategories', () => {
  it('Pão e Adicionais não viram categoria, pela ligação do cadastro e não pelo nome', () => {
    expect(orderCategories(BREAD_MENU)).toEqual([
      'Tradicional',
      'Artesanal',
      'Refrigerantes',
    ]);
  });

  it('uma categoria a que nenhum item aponta aparece, mesmo chamada Adicionais', () => {
    const loose = { ...COCA, categoryId: 40, categoryName: 'Adicionais' };
    const menu = [{ ...X_SALADA, addonCategoryId: null }, loose];
    expect(orderCategories(menu)).toEqual(['Tradicional', 'Adicionais']);
  });
});
