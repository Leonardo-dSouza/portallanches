import { recipeBookOf, type MenuRecipe } from './recipe-book.js';

const PAO = 10;
const COCA = 20;

describe('recipeBookOf', () => {
  it('composição própria em milésimos; combo soma os itens vezes a quantidade', () => {
    const products: MenuRecipe[] = [
      {
        id: 1,
        components: [{ supplyId: PAO, quantity: '1' }],
        bundleItems: [],
      },
      {
        id: 2,
        components: [{ supplyId: COCA, quantity: '1' }],
        bundleItems: [],
      },
      {
        id: 3,
        components: [],
        bundleItems: [
          { productId: 1, quantity: 2 },
          { productId: 2, quantity: 1 },
          { productId: 404, quantity: 1 },
        ],
      },
    ];

    const book = recipeBookOf(products);

    expect(book.get(1)).toEqual([{ supplyId: PAO, milli: 1000 }]);
    expect(book.get(3)).toEqual([
      { supplyId: PAO, milli: 2000 },
      { supplyId: COCA, milli: 1000 },
    ]);
  });
});
