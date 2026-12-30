import { moneyToCents } from '../api/money';
import type { OrderItem, SaleRemovable } from '../api/types';
import type { DraftDiscount } from './draft-discount';
import type { MenuItem } from './menu-lookup';

/** Adicional na linha, com a quantidade por unidade do item (2× X Salada + bacon = 2 bacon). */
export interface DraftAddon {
  productId: number;
  name: string;
  unitPrice: string;
  quantity: number;
}

/** O item da escolha obrigatória da linha (o pão do artesanal, 2026-11-08), 1 por unidade. */
export interface DraftChoice {
  productId: number;
  name: string;
  unitPrice: string;
}

/** Linha da comanda enquanto o caixa digita (o preço é o do cadastro ou o da época). */
export interface DraftLine {
  /** Só da tela: o mesmo produto pode estar em várias linhas (puro e com bacon). */
  id: number;
  productId: number;
  name: string;
  menuNumber: number | null;
  categoryName: string;
  unitPrice: string;
  quantity: number;
  /** Observação para a comanda; '' = nenhuma. */
  note: string;
  /** O pão escolhido; null = sem escolha (item sem escolha, ou ainda falta escolher). */
  choice: DraftChoice | null;
  addons: DraftAddon[];
  /** Ingredientes tirados de todas as unidades da linha; não mudam o preço. */
  removals: SaleRemovable[];
  /**
   * Só nas linhas que vieram do pedido salvo (edição, 2026-10-15): a identidade para comparar
   * com o que era. O `id` não serve: uma linha nova pode reaproveitar o de uma que saiu.
   */
  savedId?: number;
  /** O desconto do item inteiro (card 23, 2026-12-30); ausente = nenhum. */
  discount?: DraftDiscount;
}

export const MAX_LINE_QUANTITY = 99;

const nextLineId = (lines: DraftLine[]) =>
  Math.max(0, ...lines.map((line) => line.id)) + 1;

/** Linha nova; o preço de um produto que já está na comanda é o mesmo (o da época, na edição). */
function newLine(
  lines: DraftLine[],
  item: MenuItem,
  quantity: number,
): DraftLine {
  const samePrice = lines.find((line) => line.productId === item.id)?.unitPrice;
  return {
    id: nextLineId(lines),
    productId: item.id,
    name: item.name,
    menuNumber: item.menuNumber,
    categoryName: item.categoryName,
    unitPrice: samePrice ?? item.salePrice,
    quantity: Math.min(quantity, MAX_LINE_QUANTITY),
    note: '',
    choice: null,
    addons: [],
    removals: [],
  };
}

/**
 * Põe o item numa linha nova no fim, mesmo que o produto já esteja na comanda: o adicional e
 * a observação seguintes ("+bacon", F4) agem só nele. Somar na linha pura que já existia fazia
 * o açaí puro virar "2× com leite" no "+leite" seguinte (bug de 2026-10-10). As linhas iguais
 * se juntam ao salvar (`mergeIdenticalLines`).
 *
 * @example addLine([], xSalada, 2)[0].quantity // 2
 */
export function addLine(
  lines: DraftLine[],
  item: MenuItem,
  quantity: number,
): DraftLine[] {
  return [...lines, newLine(lines, item, quantity)];
}

/** Maior quantidade da linha com cada adicional cabendo em 99 no total. */
export function maxParentQuantity(line: DraftLine): number {
  const perUnit = Math.max(1, ...line.addons.map((addon) => addon.quantity));
  return Math.floor(MAX_LINE_QUANTITY / perUnit);
}

/**
 * Soma `delta` na quantidade de uma linha; no zero ela sai.
 *
 * @example changeQuantity(lines, line.id, -1)
 */
export function changeQuantity(
  lines: DraftLine[],
  lineId: number,
  delta: number,
): DraftLine[] {
  return lines
    .map((line) =>
      line.id === lineId
        ? {
            ...line,
            quantity: Math.min(line.quantity + delta, maxParentQuantity(line)),
          }
        : line,
    )
    .filter((line) => line.quantity > 0);
}

/** "+"/"-" com o campo vazio: mexe na última linha. */
export function adjustLast(lines: DraftLine[], delta: number): DraftLine[] {
  const last = lines.at(-1);
  return last ? changeQuantity(lines, last.id, delta) : lines;
}

/** Uma unidade do item com o pão e os adicionais dela, em centavos. */
const unitCents = (line: DraftLine) =>
  line.addons.reduce(
    (sum, addon) => sum + addon.quantity * moneyToCents(addon.unitPrice),
    moneyToCents(line.unitPrice) +
      (line.choice ? moneyToCents(line.choice.unitPrice) : 0),
  );

/**
 * Prévia do total enquanto digita (itens com adicionais + taxa), em centavos inteiros. É só
 * para mostrar: o valor gravado é o que a API calcula com o preço do cadastro.
 *
 * @example previewTotalCents(lines, '4.50') // 6490
 */
export function previewTotalCents(lines: DraftLine[], fee: string): number {
  const items = lines.reduce(
    (sum, line) => sum + line.quantity * unitCents(line),
    0,
  );
  return items + (fee ? moneyToCents(fee) : 0);
}

/**
 * Nome da linha para os botões: com o mesmo produto em mais de uma linha, entra o número
 * dela ("X Salada (linha 2)"), para cada botão ter nome único.
 *
 * @example lineLabel(lines, lines[1]) // 'X Salada (linha 2)'
 */
export function lineLabel(lines: DraftLine[], line: DraftLine): string {
  const same = lines.filter(
    (other) =>
      other.name === line.name && other.categoryName === line.categoryName,
  );
  if (same.length < 2) return line.name;
  return `${line.name} (linha ${same.indexOf(line) + 1})`;
}

/** O pedido grava o adicional pelo total da linha; a comanda conta por unidade do lanche. */
function addonsPerUnit(item: OrderItem): DraftLine['addons'] {
  return item.addons.map((addon) => ({
    productId: addon.productId,
    name: addon.productName,
    unitPrice: addon.unitPrice,
    quantity: addon.quantity / item.quantity,
  }));
}

/** O desconto gravado do item, congelado sobre a quantidade que ele tinha. */
function savedLineDiscount(item: OrderItem): Pick<DraftLine, 'discount'> {
  const { lineDiscount, quantity } = item;
  if (!lineDiscount) return {};
  return { discount: { from: 'saved', ...lineDiscount, base: quantity } };
}

/** Uma linha gravada virando linha da comanda; o adicional volta a ser por unidade do lanche. */
function draftLineOf(item: OrderItem, index: number): DraftLine {
  return {
    id: index + 1,
    savedId: index + 1,
    productId: item.productId,
    name: item.productName,
    menuNumber: item.menuNumber,
    categoryName: item.categoryName,
    unitPrice: item.unitPrice,
    quantity: item.quantity,
    note: item.note ?? '',
    choice: item.choice && {
      productId: item.choice.productId,
      name: item.choice.productName,
      unitPrice: item.choice.unitPrice,
    },
    addons: addonsPerUnit(item),
    removals: item.removals.map(({ supplyId, supplyName }) => ({
      supplyId,
      name: supplyName,
    })),
    ...savedLineDiscount(item),
  };
}

/** Linhas de um pedido gravado, para editar (mantêm o preço da época; adicional por unidade). */
export function linesOfOrder(items: OrderItem[]): DraftLine[] {
  return items.map(draftLineOf);
}

/**
 * Devolve à comanda uma linha salva que tinha saído (o "Desfazer" da edição), com um `id` novo
 * de tela e o mesmo `savedId`.
 *
 * @example restoreSavedLine(lines, linhaQueSaiu).at(-1)?.savedId // 2
 */
export function restoreSavedLine(
  lines: DraftLine[],
  line: DraftLine,
): DraftLine[] {
  return [...lines, { ...line, id: nextLineId(lines) }];
}
