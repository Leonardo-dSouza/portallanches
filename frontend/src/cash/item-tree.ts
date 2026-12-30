import { moneyToCents, multiplyMoney } from '../api/money';
import type { OrderItem } from '../api/types';
import { isArtisanal } from './artisanal';
import { discountNote } from './discount/discount-labels';
import { lineDiscountCents } from './order-discount-totals';
import type { DraftLine } from './order-lines';
import { removalLabels } from './removal-labels';

/** Açaí sem adicional sai "Açaí 300ml Puro" (pedido do usuário, 2026-10-10). */
const PLAIN_LABEL_CATEGORY = 'Açaí';
const PLAIN_LABEL = 'Puro';
const ADD_PREFIX = /^add\s+/i;

/** Adicional embaixo do item, com o preço de uma unidade e o total (por unidade × itens). */
export interface ItemAddonRow {
  key: string;
  label: string;
  /** Sem o "Add " (a comanda impressa abrevia e monta o "+1 bacon" dela). */
  name: string;
  /** Quantos em cada unidade do item. */
  perUnit: number;
  unitPrice: string;
  total: string;
}

/** O pão do lanche (2026-11-08): sai embaixo do nome, sem "+" e sem preço. */
export interface ItemChoiceRow {
  name: string;
  /** Preço de 1 (hoje R$ 0): soma no unitário do lanche na comanda. */
  unitPrice: string;
}

/** Linha da árvore do pedido: o item com o preço e, embaixo, o pão, os adicionais e a observação. */
export interface ItemTreeRow {
  key: string;
  /** O produto do item: a comanda acha nele os itens do combo (2026-11-21). */
  productId: number;
  quantity: number;
  /** Nome para mostrar (com o "Puro" do açaí sem adicional); o banco guarda o do produto. */
  name: string;
  artisanal: boolean;
  /** Item com número no cardápio (Tradicional e Artesanal): no papel, sai em duas linhas. */
  lanche: boolean;
  unitPrice: string;
  /** Unitário × quantidade, sem os adicionais (eles têm o total deles). */
  total: string;
  choice: ItemChoiceRow | null;
  addons: ItemAddonRow[];
  /** Ingredientes tirados, como aparecem ("s/ Tomate"). */
  removals: string[];
  /** Observação para a comanda; '' = nenhuma. */
  note: string;
  /** "Brinde −R$ 22,00" (card 23), só na tela: no papel sai uma linha com a soma. */
  discountNote?: string;
}

/** O que a árvore precisa de um item, gravado ou ainda na comanda. */
interface RowSource {
  key: string;
  productId: number;
  quantity: number;
  name: string;
  menuNumber: number | null;
  categoryName: string;
  unitPrice: string;
  note: string;
  choice: ItemChoiceRow | null;
  addons: {
    productId: number;
    name: string;
    unitPrice: string;
    perUnit: number;
  }[];
  removals: { name: string }[];
  discountNote?: string;
}

/**
 * O nome do adicional sem o "Add " da planilha (embaixo do item, ele já é um adicional).
 *
 * @example withoutAddPrefix('Add bacon') // 'bacon'
 */
export function withoutAddPrefix(name: string): string {
  return name.replace(ADD_PREFIX, '');
}

/**
 * Como o adicional aparece embaixo do item (pedido do usuário, 2026-10-10: mais curto):
 * "Add bacon" → "+ bacon"; mais de um por unidade leva a quantidade.
 *
 * @example addonLabel('Add bacon', 2) // '+ 2× bacon'
 */
export function addonLabel(name: string, perUnit: number): string {
  const short = withoutAddPrefix(name);
  return perUnit > 1 ? `+ ${perUnit}× ${short}` : `+ ${short}`;
}

function displayName(source: RowSource): string {
  const plain =
    source.categoryName === PLAIN_LABEL_CATEGORY && source.addons.length === 0;
  return plain ? `${source.name} ${PLAIN_LABEL}` : source.name;
}

function rowOf(source: RowSource): ItemTreeRow {
  return {
    key: source.key,
    productId: source.productId,
    quantity: source.quantity,
    name: displayName(source),
    // Tradicional e artesanal repetem o nome; a comanda marca o artesanal.
    artisanal: isArtisanal(source.categoryName),
    lanche: source.menuNumber !== null,
    unitPrice: source.unitPrice,
    total: multiplyMoney(source.unitPrice, source.quantity),
    choice: source.choice,
    addons: source.addons.map((addon) => ({
      key: `${source.key}-${addon.productId}`,
      label: addonLabel(addon.name, addon.perUnit),
      name: withoutAddPrefix(addon.name),
      perUnit: addon.perUnit,
      unitPrice: addon.unitPrice,
      total: multiplyMoney(addon.unitPrice, addon.perUnit * source.quantity),
    })),
    removals: removalLabels(source.removals.map((removal) => removal.name)),
    note: source.note,
    ...(source.discountNote && { discountNote: source.discountNote }),
  };
}

const savedDiscountNote = ({ lineDiscount }: OrderItem): string | undefined =>
  lineDiscount &&
  discountNote(lineDiscount.kind, moneyToCents(lineDiscount.amount));

function draftDiscountNote(line: DraftLine): string | undefined {
  const cents = lineDiscountCents(line);
  return line.discount && cents > 0
    ? discountNote(line.discount.kind, cents)
    : undefined;
}

/**
 * Árvore de um pedido gravado (pedido do usuário, 2026-10-09: "X Salada / | - + bacon /
 * | - Sem tomate"), na lista de pedidos, na Análise e, depois, na comanda impressa.
 *
 * @example treeOfOrderItems(order.items)[0].addons[0].label // '+ bacon'
 */
export function treeOfOrderItems(items: OrderItem[]): ItemTreeRow[] {
  return items.map((item, index) =>
    rowOf({
      ...item,
      key: `${index}-${item.productId}`,
      name: item.productName,
      note: item.note ?? '',
      choice: item.choice && {
        name: item.choice.productName,
        unitPrice: item.choice.unitPrice,
      },
      addons: item.addons.map((addon) => ({
        ...addon,
        name: addon.productName,
        perUnit: addon.quantity / item.quantity,
      })),
      removals: item.removals.map((removal) => ({ name: removal.supplyName })),
      discountNote: savedDiscountNote(item),
    }),
  );
}

/**
 * A mesma árvore para a comanda enquanto o caixa digita (adicional já por unidade).
 *
 * @example treeOfDraft(lines)[0].total // '35.60'
 */
export function treeOfDraft(lines: DraftLine[]): ItemTreeRow[] {
  return lines.map((line) =>
    rowOf({
      ...line,
      key: String(line.id),
      choice: line.choice && {
        name: line.choice.name,
        unitPrice: line.choice.unitPrice,
      },
      addons: line.addons.map((addon) => ({
        ...addon,
        perUnit: addon.quantity,
      })),
      discountNote: draftDiscountNote(line),
    }),
  );
}

/**
 * O que vai embaixo do item, em texto: o pão, os adicionais, as retiradas e a observação.
 *
 * @example detailsOf(row) // ['Pão Brioche', '+ bacon', 's/ Ovo', 'bem passado']
 */
export function detailsOf(row: ItemTreeRow): string[] {
  const details = [
    ...(row.choice ? [row.choice.name] : []),
    ...row.addons.map((addon) => addon.label),
    ...row.removals,
  ];
  return row.note ? [...details, row.note] : details;
}

/**
 * O nome com a marca do artesanal (Cadastros → Comanda; antes era o "(art.)" fixo), na tela e
 * no papel.
 *
 * @example nameWithMark(row, 'Art') // 'X Salada Art'
 */
export function nameWithMark(row: ItemTreeRow, mark: string): string {
  return row.artisanal ? `${row.name} ${mark}` : row.name;
}

const rowText = (row: ItemTreeRow, mark: string) => {
  const details = detailsOf(row);
  const suffix = details.length ? ` (${details.join('; ')})` : '';
  return `${row.quantity}× ${nameWithMark(row, mark)}${suffix}`;
};

/**
 * Pedido numa linha de texto (título da lista de pedidos).
 *
 * @example describeItems(order.items, 'Art') // '2× X Salada (+ bacon; sem tomate), 1× X Salada Art'
 */
export function describeItems(items: OrderItem[], mark: string): string {
  return treeOfOrderItems(items)
    .map((row) => rowText(row, mark))
    .join(', ');
}
