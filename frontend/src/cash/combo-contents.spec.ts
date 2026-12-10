import { X_SALADA } from '../test-support/order-menu';
import { comboContentLabel, comboContentsOf } from './combo-contents';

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

describe('comboContentsOf', () => {
  it('itens do combo pelo cardápio do dia, com o adicional logo depois do lanche', () => {
    expect(
      comboContentsOf([X_SALADA, COMBO_BACON], 12).map((item) => item.name),
    ).toEqual([
      'X Bacon Salada',
      'Add Cheddar Fatia',
      'Guaraná Antarctica Lata 350ml',
    ]);
  });

  it('item que não é combo ou que está fora do cardápio do dia: nada', () => {
    expect(comboContentsOf([X_SALADA, COMBO_BACON], X_SALADA.id)).toEqual([]);
    expect(comboContentsOf([X_SALADA], 12)).toEqual([]);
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
