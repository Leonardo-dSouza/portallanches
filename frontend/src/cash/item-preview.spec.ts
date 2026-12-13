import { parseItemCommand } from './item-command';
import {
  activeOptionOf,
  chosenItem,
  optionsOf,
  previewOf,
  type ItemPreview,
} from './item-preview';
import type { DraftLine } from './order-lines';
import type { MenuItem } from './menu-lookup';

const item = (
  id: number,
  name: string,
  categoryName: string,
  menuNumber: number | null,
): MenuItem => ({
  id,
  name,
  categoryId: 1,
  categoryName,
  addonCategoryId: null,
  choiceCategoryId: null,
  sortOrder: 0,
  menuNumber,
  salePrice: '10.00',
  ifoodPrice: null,
  stockLeft: null,
  stockSupplies: [],
  removables: [],
  bundleItems: [],
});

// Na ordem que a API manda (categoria, número; sem número, pelo nome): a busca a mantém.
const MENU = [
  item(1, 'X Salada', 'Tradicional', 9),
  item(2, 'X Salada', 'Artesanal', 9),
  item(6, 'Coca Cola 2l', 'Refrigerantes', null),
  item(5, 'Coca Cola 600ml', 'Refrigerantes', null),
];
const preview = (text: string, active = 0) =>
  previewOf(parseItemCommand(text), MENU, active);

describe('previewOf', () => {
  it('número mostra o item que o Enter vai pôr, com a quantidade', () => {
    expect(preview('2*9.')).toEqual({
      kind: 'item',
      item: MENU[1],
      quantity: 2,
    });
  });

  it('busca lista os itens e marca o escolhido pelas setas', () => {
    expect(preview('coca', 1)).toEqual({
      kind: 'results',
      items: [MENU[2], MENU[3]],
      active: 1,
      quantity: 1,
    });
  });

  it('a seta não passa do fim nem do começo da lista', () => {
    expect(preview('coca', 7)).toMatchObject({ active: 1 });
    expect(preview('coca', -3)).toMatchObject({ active: 0 });
  });

  it('número fora do cardápio, busca sem resultado e texto inválido viram aviso', () => {
    expect(preview('99')).toEqual({
      kind: 'problem',
      message: 'O 99 não está no cardápio (ou está sem preço)',
    });
    expect(preview('cox')).toEqual({
      kind: 'problem',
      message: 'Nenhum item com "cox"',
    });
    expect(preview('0*9')).toMatchObject({ kind: 'problem' });
  });

  it('vazio e "+"/"-" não mostram item', () => {
    expect(preview('')).toEqual({ kind: 'idle' });
    expect(preview('+')).toEqual({ kind: 'adjust', delta: 1 });
  });
});

describe('chosenItem', () => {
  it('é o item do número ou o marcado na busca', () => {
    expect(chosenItem(preview('9'))?.id).toBe(1);
    expect(chosenItem(preview('coca', 1))?.id).toBe(5);
    expect(chosenItem(preview('99'))).toBeNull();
  });
});

describe('optionsOf', () => {
  it('o item do número vira uma lista de uma opção (clicável como a busca)', () => {
    expect(optionsOf(preview('2*9.'))).toEqual({
      items: [MENU[1]],
      active: 0,
      quantity: 2,
    });
  });

  it('a busca mantém a lista, o escolhido e a quantidade', () => {
    // A ordem do cardápio (a da API): "Coca Cola 2l" vem antes de "Coca Cola 600ml".
    expect(optionsOf(preview('2*coca', 1))).toEqual({
      items: [MENU[2], MENU[3]],
      active: 1,
      quantity: 2,
    });
  });

  it('aviso, vazio e ajuste não têm opções', () => {
    expect(optionsOf(preview('99'))).toBeNull();
    expect(optionsOf(preview(''))).toBeNull();
    expect(optionsOf(preview('+'))).toBeNull();
  });
});

describe('activeOptionOf', () => {
  const line = {} as DraftLine;

  it('item achado pelo número ou busca: a opção das setas; sem lista, null', () => {
    expect(activeOptionOf(preview('9.'))).toBe(0);
    expect(activeOptionOf(preview('coca', 1))).toBe(1);
    expect(activeOptionOf(preview(''))).toBeNull();
  });

  it('retirada e a pergunta do pão também marcam a opção ativa', () => {
    const removals: ItemPreview = {
      kind: 'removals',
      choices: [],
      active: 2,
      line,
    };
    const choice: ItemPreview = {
      kind: 'choice',
      line,
      options: [],
      active: 1,
      subject: 'o pão',
    };
    expect(activeOptionOf(removals)).toBe(2);
    expect(activeOptionOf(choice)).toBe(1);
  });
});
