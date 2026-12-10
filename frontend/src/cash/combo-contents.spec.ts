import { X_SALADA } from '../test-support/order-menu';
import { comboContentLabel, comboPartsOf } from './combo-contents';

const COMBO_BACON = {
  ...X_SALADA,
  id: 12,
  name: 'Combo Bacon',
  menuNumber: null,
  categoryName: 'Combos',
  bundleItems: [
    { name: 'X Bacon Salada', quantity: 1, addon: false },
    { name: 'Guaraná Antarctica Lata 350ml', quantity: 1, addon: false },
    { name: 'Add Cheddar Fatia', quantity: 1, addon: true },
  ],
};

describe('comboPartsOf', () => {
  it('o lanche com os adicionais do combo e, à parte, o resto (a bebida)', () => {
    // O adicional pago e a retirada são do lanche: saem entre as duas partes (2026-12-10).
    const parts = comboPartsOf([X_SALADA, COMBO_BACON], 12);
    expect(parts.main.map((item) => item.name)).toEqual([
      'X Bacon Salada',
      'Add Cheddar Fatia',
    ]);
    expect(parts.rest.map((item) => item.name)).toEqual([
      'Guaraná Antarctica Lata 350ml',
    ]);
  });

  it('item que não é combo ou que está fora do cardápio do dia: nada', () => {
    const empty = { main: [], rest: [] };
    expect(comboPartsOf([X_SALADA, COMBO_BACON], X_SALADA.id)).toEqual(empty);
    expect(comboPartsOf([X_SALADA], 12)).toEqual(empty);
  });
});

describe('comboContentLabel', () => {
  it('quantidade e nome; o adicional com "+" e sem o "Add "', () => {
    expect(
      comboContentLabel({ name: 'X Bacon Salada', quantity: 1, addon: false }),
    ).toBe('1× X Bacon Salada');
    expect(
      comboContentLabel({
        name: 'Add Cheddar Fatia',
        quantity: 2,
        addon: true,
      }),
    ).toBe('+ 2× Cheddar Fatia');
  });
});
