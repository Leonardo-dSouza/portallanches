import { saleMenuOn, type DatedMenuEntry } from './sale-menu.js';

const DAY = '2026-10-05';

const entry = (overrides: Partial<DatedMenuEntry>): DatedMenuEntry => ({
  id: 9,
  name: 'X Salada',
  menuNumber: 9,
  categoryId: 1,
  categoryName: 'Tradicional',
  addonCategoryId: 3,
  choiceCategoryId: null,
  sortOrder: 0,
  salePrice: '19.90',
  ifoodPrice: null,
  active: true,
  deactivatedOn: null,
  supersededPrice: null,
  stockComponents: [],
  removables: [],
  bundleItems: [],
  ...overrides,
});

const LATA = {
  supplyId: 30,
  supplyName: 'Coca-Cola Lata 350ml',
  milli: 1000,
};

describe('saleMenuOn', () => {
  it('devolve o item com o preço que valia no dia', () => {
    const menu = saleMenuOn([entry({ supersededPrice: '17.80' })], DAY, null);
    expect(menu).toEqual([
      {
        id: 9,
        name: 'X Salada',
        menuNumber: 9,
        categoryId: 1,
        categoryName: 'Tradicional',
        addonCategoryId: 3,
        choiceCategoryId: null,
        sortOrder: 0,
        salePrice: '17.80',
        ifoodPrice: null,
        stockLeft: null,
        stockSupplies: [],
        removables: [],
        bundleItems: [],
      },
    ]);
  });

  it('combo leva os itens na ordem, com a quantidade e o adicional, para a comanda abrir', () => {
    const items = [
      { name: 'X Salada', quantity: 1, addon: false },
      { name: 'Add Cheddar Fatia', quantity: 1, addon: true },
      { name: 'Guaraná Antarctica Lata 350ml', quantity: 1, addon: false },
    ];
    const [combo] = saleMenuOn([entry({ bundleItems: items })], DAY, null);
    expect(combo.bundleItems).toEqual(items);
  });

  it('tira o item sem preço e o que não vendia no dia, na ordem recebida', () => {
    const menu = saleMenuOn(
      [
        entry({ id: 1, salePrice: null }),
        entry({ id: 2, active: false, deactivatedOn: DAY }),
        entry({ id: 3, active: false, deactivatedOn: '2026-10-06' }),
        entry({ id: 4 }),
      ],
      DAY,
      null,
    );
    expect(menu.map((item) => item.id)).toEqual([3, 4]);
  });
});

describe('saleMenuOn: saldo no caixa', () => {
  const coca = entry({ id: 68, name: 'Coca lata', stockComponents: [LATA] });

  it('mostra o saldo quando está abaixo do aviso', () => {
    const stock = { balances: new Map([[30, 5000]]), warnBelow: 6 };
    expect(saleMenuOn([coca], DAY, stock)[0].stockLeft).toBe(5);
  });

  it('no aviso ou acima não mostra', () => {
    const stock = { balances: new Map([[30, 6000]]), warnBelow: 6 };
    expect(saleMenuOn([coca], DAY, stock)[0].stockLeft).toBeNull();
  });

  it('sem estoque mostra zero; item sem baixa nunca mostra', () => {
    const stock = { balances: new Map<number, number>(), warnBelow: 6 };
    const menu = saleMenuOn([coca, entry({ id: 9 })], DAY, stock);
    expect(menu.map((item) => item.stockLeft)).toEqual([0, null]);
  });

  it('item com baixa traz stockSupplies com available e perUnit, mesmo com o saldo bom', () => {
    const empty = { balances: new Map<number, number>(), warnBelow: 6 };
    const [outOfStock] = saleMenuOn([coca], DAY, empty);
    expect(outOfStock.stockSupplies).toEqual([
      {
        supplyId: 30,
        supplyName: 'Coca-Cola Lata 350ml',
        available: '0',
        perUnit: '1',
      },
    ]);

    const ok = { balances: new Map([[30, 6000]]), warnBelow: 6 };
    const [healthy] = saleMenuOn([coca], DAY, ok);
    expect(healthy.stockLeft).toBeNull();
    // Revisão de 2026-12-02: sem isto, 10 Coca com 6 no saldo só caíam no 409 ao salvar.
    expect(healthy.stockSupplies).toEqual([
      {
        supplyId: 30,
        supplyName: 'Coca-Cola Lata 350ml',
        available: '6',
        perUnit: '1',
      },
    ]);
    const [noStockDay] = saleMenuOn([coca], DAY, null);
    expect(noStockDay.stockSupplies).toEqual([]);
  });

  it('combo com stockLeft baixo traz os insumos dos itens com 3 casas sem zeros', () => {
    const combo = entry({
      id: 90,
      name: 'Combo Casal',
      stockComponents: [
        { supplyId: 30, supplyName: 'Coca-Cola Lata 350ml', milli: 2000 },
        { supplyId: 31, supplyName: 'Batata palha', milli: 250 },
      ],
      bundleItems: [
        { name: 'X Salada', quantity: 2, addon: false },
        { name: 'Coca Lata', quantity: 2, addon: false },
      ],
    });
    const stock = {
      balances: new Map([
        [30, 2000],
        [31, 2500],
      ]),
      warnBelow: 6,
    };
    const [item] = saleMenuOn([combo], DAY, stock);
    expect(item.stockLeft).toBe(1);
    expect(item.stockSupplies).toEqual([
      {
        supplyId: 30,
        supplyName: 'Coca-Cola Lata 350ml',
        available: '2',
        perUnit: '2',
      },
      {
        supplyId: 31,
        supplyName: 'Batata palha',
        available: '2.5',
        perUnit: '0.25',
      },
    ]);
  });

  it('leva os ingredientes que o caixa pode tirar', () => {
    const removables = [{ supplyId: 40, name: 'Ovo' }];
    const [item] = saleMenuOn([entry({ removables })], '2026-10-05', null);
    expect(item.removables).toEqual(removables);
  });

  it('leva o preço iFood junto (2026-11-23)', () => {
    const [item] = saleMenuOn([entry({ ifoodPrice: '24.90' })], DAY, null);
    expect([item.salePrice, item.ifoodPrice]).toEqual(['19.90', '24.90']);
  });
});
