import type {
  BundleRecipe,
  ProductLine,
} from '../contracts/product-lines-source.js';
import { catalogItem } from './item-search.fixture.js';
import { productSales, type StoreProductSales } from './product-sales.js';

const LATA = catalogItem('Coca-Cola Lata');
const LITRO = catalogItem('Coca-Cola 1L');
const MINI = catalogItem('Coca-Cola 200ml');
const X_SALADA = catalogItem('X Salada');

const store = (
  productId: number,
  quantity: number,
  revenue: string,
): StoreProductSales => ({ productId, quantity, revenue });

const line = (
  productId: number,
  quantity: number,
  channel: ProductLine['channel'],
  unitPrice = '7.00',
): ProductLine => ({ productId, quantity, unitPrice, channel });

const COMBO_03: BundleRecipe = {
  id: 14,
  name: 'Combo 03 X Salada',
  items: [{ productId: X_SALADA.id, quantity: 3 }],
};

const NONE = { lines: [], bundles: [] };

describe('productSales', () => {
  it('uma linha por produto achado, a de 0 venda também, do que mais saiu ao que menos', () => {
    const result = productSales({
      matches: [LATA, LITRO],
      storeRows: [store(LATA.id, 20, '140.00')],
      ...NONE,
    });

    expect(result.rows).toEqual([
      { ...LATA, quantity: 20, revenue: '140.00' },
      { ...LITRO, quantity: 0, revenue: '0.00' },
    ]);
    expect(result.total).toEqual({ quantity: 20, revenue: '140.00' });
  });

  it('desativado entra só se vendeu, marcado active false', () => {
    const sold = productSales({
      matches: [LATA, MINI],
      storeRows: [store(MINI.id, 3, '12.00')],
      ...NONE,
    });
    const unsold = productSales({
      matches: [LATA, MINI],
      storeRows: [],
      ...NONE,
    });

    expect(sold.rows.map((row) => [row.id, row.active])).toEqual([
      [MINI.id, false],
      [LATA.id, true],
    ]);
    expect(unsold.rows.map((row) => row.id)).toEqual([LATA.id]);
  });

  it('iFood fica fora do total, numa linha à parte com o bruto', () => {
    const result = productSales({
      matches: [LATA],
      storeRows: [store(LATA.id, 20, '140.00')],
      lines: [line(LATA.id, 2, 'IFOOD', '9.90'), line(LATA.id, 20, 'STORE')],
      bundles: [],
    });

    expect(result.ifood).toEqual({ quantity: 2, revenue: '19.80' });
    expect(result.total).toEqual({ quantity: 20, revenue: '140.00' });
  });

  it('sem iFood no período: ifood null', () => {
    const result = productSales({ matches: [LATA], storeRows: [], ...NONE });

    expect(result.ifood).toBeNull();
  });

  it('combo vendido 2× com 3 X Salada: 6 dentro de combos, fora do total', () => {
    const result = productSales({
      matches: [X_SALADA],
      storeRows: [store(X_SALADA.id, 10, '250.00')],
      lines: [line(COMBO_03.id, 2, 'STORE', '80.00')],
      bundles: [COMBO_03],
    });

    expect(result.inCombos).toEqual([
      { productId: X_SALADA.id, quantity: 6, combos: ['Combo 03 X Salada'] },
    ]);
    expect(result.total.quantity).toBe(10);
  });

  it('produto que só saiu em combo aparece na tabela com 0', () => {
    const result = productSales({
      matches: [X_SALADA],
      storeRows: [],
      lines: [line(COMBO_03.id, 1, 'IFOOD')],
      bundles: [COMBO_03],
    });

    expect(result.rows).toEqual([
      { ...X_SALADA, quantity: 0, revenue: '0.00' },
    ]);
    expect(result.inCombos[0].quantity).toBe(3);
  });
});

describe('productSales com desconto (card 23)', () => {
  it('o iFood soma o que foi cobrado, como as linhas da loja', () => {
    const discounted = {
      ...line(X_SALADA.id, 2, 'IFOOD', '20.00'),
      discount: '5.00',
    };
    const result = productSales({
      matches: [X_SALADA],
      storeRows: [],
      lines: [discounted],
      bundles: [],
    });
    expect(result.ifood).toEqual({ quantity: 2, revenue: '35.00' });
  });
});
