import {
  BACON,
  COCA,
  OVO,
  PAO_BRIOCHE,
  PAO_GERGELIM,
  X_SALADA,
  X_SALADA_ART,
} from '../test-support/order-menu';
import { setChoice } from './line-choice';
import { changeAddon, setNote } from './line-addons';
import {
  mergeIdenticalLines,
  setLineDiscount,
  withoutDiscounts,
} from './line-merge';
import { addLine, type DraftLine } from './order-lines';

const summary = (lines: DraftLine[]) =>
  lines.map((l) => [
    l.productId,
    l.quantity,
    l.addons.map((a) => `${a.quantity}× ${a.name}`),
    l.note,
  ]);

/** Linha do X Salada com os adicionais pedidos (na ordem dada) e a observação. */
function saladaWith(
  lines: DraftLine[],
  quantity: number,
  addons: (typeof BACON)[],
  note = '',
): DraftLine[] {
  let next = addLine(lines, X_SALADA, quantity);
  const id = next[next.length - 1].id;
  for (const addon of addons) next = changeAddon(next, id, addon, 1);
  return setNote(next, id, note);
}

describe('mergeIdenticalLines', () => {
  it('junta as linhas iguais na primeira e mantém as diferentes separadas, na ordem', () => {
    let lines = saladaWith([], 1, [BACON]);
    lines = saladaWith(lines, 1, []);
    lines = addLine(lines, COCA, 1);
    lines = saladaWith(lines, 2, [OVO]);
    lines = saladaWith(lines, 1, [OVO]);
    lines = addLine(lines, COCA, 2);
    expect(summary(mergeIdenticalLines(lines))).toEqual([
      [1, 1, ['1× Add bacon'], ''],
      [1, 1, [], ''],
      [5, 3, [], ''],
      [1, 3, ['1× Add ovo'], ''],
    ]);
  });

  it('adicionais em outra ordem contam como iguais', () => {
    let lines = saladaWith([], 1, [BACON, OVO]);
    lines = saladaWith(lines, 1, [OVO, BACON]);
    expect(mergeIdenticalLines(lines)).toHaveLength(1);
    expect(mergeIdenticalLines(lines)[0].quantity).toBe(2);
  });

  it('observação diferente ou outra quantidade do adicional não juntam', () => {
    let lines = saladaWith([], 1, [BACON], 'sem tomate');
    lines = saladaWith(lines, 1, [BACON]);
    lines = saladaWith(lines, 1, [BACON, BACON]);
    expect(summary(mergeIdenticalLines(lines))).toEqual([
      [1, 1, ['1× Add bacon'], 'sem tomate'],
      [1, 1, ['1× Add bacon'], ''],
      [1, 1, ['2× Add bacon'], ''],
    ]);
  });

  it('não passa de 99 numa linha: o resto fica na linha seguinte', () => {
    const lines = addLine(addLine([], COCA, 60), COCA, 50);
    expect(summary(mergeIdenticalLines(lines))).toEqual([
      [5, 99, [], ''],
      [5, 11, [], ''],
    ]);
  });
});

describe('mergeIdenticalLines: pão (2026-11-08)', () => {
  it('o mesmo artesanal em pães diferentes fica em duas linhas; no mesmo pão, junta', () => {
    let lines = addLine([], X_SALADA_ART, 1);
    lines = addLine(lines, X_SALADA_ART, 1);
    lines = addLine(lines, X_SALADA_ART, 1);
    lines = setChoice(lines, 1, PAO_BRIOCHE);
    lines = setChoice(lines, 2, PAO_GERGELIM);
    lines = setChoice(lines, 3, PAO_BRIOCHE);
    const merged = mergeIdenticalLines(lines);
    expect(merged.map((l) => [l.choice?.name, l.quantity])).toEqual([
      ['Pão Brioche', 2],
      ['Pão Gergelim', 1],
    ]);
  });
});

describe('desconto na linha (card 23)', () => {
  const GIFT = { from: 'typed', kind: 'GIFT', value: null } as const;
  const threeClicks = () =>
    addLine(addLine(addLine([], COCA, 1), X_SALADA, 1), COCA, 1);

  it('dar o desconto junta os cliques iguais num item só', () => {
    const lines = setLineDiscount(threeClicks(), 1, GIFT);
    expect(lines.map((l) => [l.name, l.quantity, l.discount])).toEqual([
      [COCA.name, 2, GIFT],
      [X_SALADA.name, 1, undefined],
    ]);
  });

  it('o item igual lançado depois fica em outra linha, pelo preço cheio', () => {
    const lines = addLine(setLineDiscount(threeClicks(), 1, GIFT), COCA, 1);
    expect(mergeIdenticalLines(lines)).toHaveLength(3);
  });

  it('tirar mexe só no item escolhido; linha que não existe não muda nada', () => {
    const lines = setLineDiscount(threeClicks(), 1, GIFT);
    expect(setLineDiscount(lines, 1, null)[0].discount).toBeUndefined();
    expect(setLineDiscount(lines, 99, null)).toBe(lines);
    expect(withoutDiscounts(lines).some((l) => l.discount)).toBe(false);
  });
});
