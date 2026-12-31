import type { ChosenLink } from '../../purchases/purchases.api.js';
import { choicesOf, sampleInvoice } from '../invoice-chat-fakes.fixture.js';
import {
  isCountedAlike,
  linkableItems,
  readBaseQuantity,
  staleLinks,
  startLinking,
  withLink,
  withOutside,
  withSkip,
} from './link-steps.js';

const UNTIL = '2026-12-31T12:00:00.000Z';
const LINK: ChosenLink = {
  code: '2002',
  supplyId: 33,
  supplyName: 'Caixa térmica',
  countUnit: 'un',
  baseQuantity: '1',
  unit: 'UN',
  deductOnSale: false,
  productName: 'CAIXA TERMICA 50L',
  replaces: null,
};
const invoice = sampleInvoice();
const positionsOf = (skippedCodes: string[] = [], items = invoice.items) =>
  linkableItems(
    { invoice: { ...invoice, items }, choices: choicesOf({ skippedCodes }) },
    [2, 3, 4],
  ).map(({ position }) => position);

describe('linkableItems', () => {
  it('do mais caro para o mais barato, sem o que não é para ligar', () => {
    expect(positionsOf()).toEqual([3, 2]);
    expect(positionsOf(['2002'])).toEqual([2]);
  });

  it('código repetido entra uma vez só', () => {
    const again = { ...invoice.items[2], position: 4 };
    expect(positionsOf([], [...invoice.items, again])).toEqual([3, 2]);
  });
});

describe('passos da ligação', () => {
  const opened = startLinking({ invoice, choices: choicesOf() }, [3, 2], UNTIL);

  it('item que não existe ou de fora é recusado', () => {
    const start = (position: number) =>
      startLinking(
        { invoice, choices: choicesOf({ outsidePositions: [2] }) },
        [position],
        UNTIL,
      );
    expect(() => start(9)).toThrow('Item 9 não existe na nota (itens 1 a 3)');
    expect(() => start(2)).toThrow(/escreva dentro 2/);
  });

  it('cada resposta passa ao próximo item', () => {
    const linked = withLink(opened, LINK);
    expect(linked.links).toEqual([LINK]);
    expect(linked.linking).toMatchObject({ queue: [2], done: [3] });
    const skipped = withSkip(linked, '7890000000017');
    expect(skipped.skippedCodes).toEqual(['7890000000017']);
    expect(skipped.linking).toMatchObject({ queue: [], done: [3, 2] });
    expect(withOutside(opened, [3]).outsidePositions).toEqual([3]);
  });

  it('ligar desfaz o "não ligar", e o contrário também', () => {
    const skipped = withSkip(opened, '2002');
    expect(withLink(skipped, LINK).skippedCodes).toEqual([]);
    expect(withSkip(withLink(opened, LINK), '2002').links).toEqual([]);
  });
});

describe('staleLinks', () => {
  const stored = (supplyId: number) => [{ ...LINK, supplyId }];
  const choices = choicesOf({ links: [LINK] });

  it('só a ligada a outro insumo depois da escolha', () => {
    expect(staleLinks(choices, [])).toEqual([]);
    expect(staleLinks(choices, stored(33))).toEqual([]);
    expect(staleLinks(choices, stored(10))).toEqual([LINK]);
    const replacing = choicesOf({ links: [{ ...LINK, replaces: 10 }] });
    expect(staleLinks(replacing, stored(10))).toEqual([]);
    expect(staleLinks(replacing, [])).toHaveLength(1);
  });
});

describe('readBaseQuantity', () => {
  it.each([
    ['12', 'un', '12'],
    ['12 unidades', 'un', '12'],
    ['0,5', 'kg', '0.5'],
    ['1,01 kg', 'kg', '1.01'],
    ['500 g', 'kg', '0.5'],
    ['900ml', 'L', '0.9'],
  ])('%s em %s: %s', (text, unit, expected) => {
    expect(readBaseQuantity(text, unit)).toBe(expected);
  });

  it.each([
    ['0', 'un'],
    ['doze', 'un'],
    ['500 g', 'un'],
    ['2 kg', 'un'],
    ['1,2345', 'kg'],
    ['-3', 'un'],
  ])('não serve: %s em %s', (text, unit) => {
    expect(readBaseQuantity(text, unit)).toBeNull();
  });
});

describe('isCountedAlike', () => {
  it('kg com kg não precisa de pergunta; un com un precisa: pode ser pacote', () => {
    expect(isCountedAlike('KG', 'kg')).toBe(true);
    expect(isCountedAlike('Lt', 'L')).toBe(true);
    expect(isCountedAlike('UN', 'un')).toBe(false);
    expect(isCountedAlike('UN', 'kg')).toBe(false);
  });
});
