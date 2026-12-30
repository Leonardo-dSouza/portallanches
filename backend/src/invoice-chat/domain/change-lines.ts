import { brl, dayMonth } from '../../assistant/domain/card-format.js';
import type { DraftChoices } from './draft-choices.js';

/** O que a frase precisa e não está nas escolhas. */
export interface ChangeContext {
  typeName: string | null;
  /** Itens que entram no estoque depois da mudança. */
  stockPositions: readonly number[];
}

const NO_CHANGE = 'Já estava assim, nada mudou';
/** Com os botões, o corpo da mensagem vai até 1.024 caracteres. */
const MAX_LINES = 12;

/**
 * Valor sem o "R$", como nas linhas dos itens.
 *
 * @example plainMoney('1009.90') // '1.009,90'
 */
export const plainMoney = (money: string): string =>
  brl(money).replace(/^R\$\s/, '');

const added = (before: readonly number[], after: readonly number[]) =>
  after.filter((position) => !before.includes(position));

/** Uma linha para todos os itens do mesmo caso; nenhuma se não há item. */
function itemsLine(positions: number[], one: string, many = one): string[] {
  if (positions.length === 0) return [];
  if (positions.length === 1) return [`Item ${positions[0]}: ${one}`];
  const first = positions.slice(0, -1).join(', ');
  return [`Itens ${first} e ${positions.at(-1)}: ${many}`];
}

function discountLines(before: DraftChoices, after: DraftChoices): string[] {
  const discountAt = ({ itemDiscounts }: DraftChoices, position: number) =>
    itemDiscounts.find((d) => d.position === position)?.discount ?? null;
  const positions = [...before.itemDiscounts, ...after.itemDiscounts].map(
    ({ position }) => position,
  );
  return [...new Set(positions)]
    .filter((at) => discountAt(before, at) !== discountAt(after, at))
    .sort((a, b) => a - b)
    .map((at) => {
      const discount = discountAt(after, at);
      const now = discount
        ? `desconto de ${plainMoney(discount)}`
        : 'sem desconto';
      return `Item ${at}: ${now}`;
    });
}

function stockLines(
  before: DraftChoices,
  after: DraftChoices,
  stockPositions: readonly number[],
): string[] {
  const removed = added(before.excludedStock, after.excludedStock);
  const returned = added(after.excludedStock, before.excludedStock);
  const entering = returned.filter((at) => stockPositions.includes(at));
  const others = returned.filter((at) => !stockPositions.includes(at));
  return [
    ...itemsLine(removed, 'não entra no estoque', 'não entram no estoque'),
    ...itemsLine(entering, 'entra no estoque', 'entram no estoque'),
    ...itemsLine(others, 'sem controle de estoque'),
  ];
}

/**
 * O que a correção mudou de fato, uma linha por mudança: a lista de itens não vai de novo, então é por aqui que a
 * pessoa confere.
 *
 * @example changeLines(before, after, { typeName: 'Gás', stockPositions: [1] }) // ['Item 11: desconto de 1,60']
 */
export function changeLines(
  before: DraftChoices,
  after: DraftChoices,
  { typeName, stockPositions }: ChangeContext,
): string[] {
  const wasOutside = before.outsidePositions;
  const isOutside = after.outsidePositions;
  const lines = [
    ...discountLines(before, after),
    ...itemsLine(added(wasOutside, isOutside), 'fora da lanchonete'),
    ...itemsLine(added(isOutside, wasOutside), 'da lanchonete'),
    ...stockLines(before, after, stockPositions),
    ...(before.expenseTypeId === after.expenseTypeId
      ? []
      : [`Tipo trocado para ${typeName}`]),
    ...(before.businessDate === after.businessDate
      ? []
      : [`Noite trocada para ${dayMonth(after.businessDate)}`]),
  ];
  if (lines.length === 0) return [NO_CHANGE];
  if (lines.length <= MAX_LINES) return lines;
  const hidden = lines.length - MAX_LINES;
  const rest = hidden === 1 ? '1 mudança' : `${hidden} mudanças`;
  return [...lines.slice(0, MAX_LINES), `E mais ${rest}`];
}
