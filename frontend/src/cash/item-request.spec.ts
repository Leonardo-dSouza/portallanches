import { itemsRequestOf } from './item-request';
import type { DraftLine } from './order-lines';

const line = (id: number, fields: Partial<DraftLine> = {}): DraftLine => ({
  id,
  productId: 1,
  name: 'X Salada',
  menuNumber: 9,
  categoryName: 'Tradicional',
  unitPrice: '17.80',
  quantity: 1,
  note: '',
  choice: null,
  addons: [],
  removals: [],
  ...fields,
});

describe('itemsRequestOf', () => {
  it('junta as linhas idênticas e manda só produto, quantidade, observação e adicionais', () => {
    const bacon = {
      productId: 33,
      name: 'Add bacon',
      unitPrice: '6.00',
      quantity: 1,
    };
    const lines = [
      line(1),
      line(2),
      line(3, { note: 'sem tomate', addons: [bacon] }),
    ];

    expect(itemsRequestOf(lines)).toEqual([
      { productId: 1, quantity: 2 },
      {
        productId: 1,
        quantity: 1,
        note: 'sem tomate',
        addons: [{ productId: 33, quantity: 1 }],
      },
    ]);
  });
});

describe('itemsRequestOf: retirada', () => {
  const ovo = { supplyId: 3, name: 'Ovo' };
  const alface = { supplyId: 1, name: 'Alface' };

  it('manda só os ids e não junta linha com retirada diferente', () => {
    expect(itemsRequestOf([line(1, { removals: [ovo] }), line(2)])).toEqual([
      { productId: 1, quantity: 1, removedSupplyIds: [3] },
      { productId: 1, quantity: 1 },
    ]);
  });

  it('as mesmas retiradas, em qualquer ordem, se juntam', () => {
    const lines = [
      line(1, { removals: [ovo, alface] }),
      line(2, { removals: [alface, ovo] }),
    ];
    expect(itemsRequestOf(lines)).toEqual([
      { productId: 1, quantity: 2, removedSupplyIds: [3, 1] },
    ]);
  });
});

describe('itemsRequestOf: pão (2026-11-08)', () => {
  it('manda o pão escolhido em choiceProductId; sem escolha, não manda', () => {
    const choice = { productId: 67, name: 'Pão Brioche', unitPrice: '0.00' };
    expect(itemsRequestOf([line(1, { productId: 2, choice })])).toEqual([
      { productId: 2, quantity: 1, choiceProductId: 67 },
    ]);
    expect(itemsRequestOf([line(1)])[0]).not.toHaveProperty('choiceProductId');
  });
});

describe('itemsRequestOf: desconto salvo', () => {
  it('a linha que mantém o desconto diz qual era no pedido salvo', () => {
    const saved = { from: 'saved', kind: 'COST', amount: '2.71', base: 1 };
    const kept = line(2, {
      savedId: 2,
      discount: saved as DraftLine['discount'],
    });
    expect(itemsRequestOf([kept, line(3, { savedId: 3 })], true)).toEqual([
      { productId: 1, quantity: 1, savedLine: 2 },
      { productId: 1, quantity: 1, discount: null },
    ]);
  });
});
