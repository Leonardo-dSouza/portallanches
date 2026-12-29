import type { SearchableItem } from './item-search.js';
import { supplyChoice } from './supply-choice.js';

const item = (id: number, name: string, category = ''): SearchableItem => ({
  id,
  name,
  category,
  active: true,
});

const SUPPLIES = [
  item(1, 'Coca-Cola 2L', 'Bebidas'),
  item(2, 'Coca-Cola 600ml', 'Bebidas'),
  item(3, 'Coca-Cola Zero 600ml', 'Bebidas'),
  item(4, 'Pão de Hambúrguer', 'Pães'),
  item(5, 'Ovo', 'Geladeira'),
];

describe('supplyChoice', () => {
  it.each([
    ['ovos', 5],
    ['pão de hambúrguer', 4],
    ['coca 2L', 1],
    ['coca 2 litros', 1],
    ['coca zero 600 ml', 3],
  ])('"%s" escolhe sozinho', (text, chosen) => {
    expect(supplyChoice(text, SUPPLIES).chosen).toBe(chosen);
  });

  it('palavra genérica não escolhe, nem com um resultado só', () => {
    expect(supplyChoice('pão', SUPPLIES)).toEqual({
      chosen: null,
      options: [4],
    });
    expect(supplyChoice('coca', SUPPLIES).options).toHaveLength(3);
    expect(supplyChoice('coca 600ml', SUPPLIES).chosen).toBeNull();
  });

  it('apelido ensinado escolhe quando é de um só', () => {
    const one = [{ alias: 'cocao', itemIds: [1] }];
    const two = [{ alias: 'cocao', itemIds: [1, 2] }];
    expect(supplyChoice('cocao', SUPPLIES, one).chosen).toBe(1);
    expect(supplyChoice('cocao', SUPPLIES, two)).toEqual({
      chosen: null,
      options: [1, 2],
    });
  });

  it('nada parecido', () => {
    expect(supplyChoice('detergente', SUPPLIES)).toEqual({
      chosen: null,
      options: [],
    });
  });
});
