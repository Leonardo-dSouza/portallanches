import { centsToMoney, moneyToCents, multiplyMoney } from '../api/money';
import type { SaleBundleItem, SaleMenuItem } from '../api/types';
import {
  nameWithMark,
  withoutAddPrefix,
  type ItemTreeRow,
} from '../cash/item-tree';
import { comboPartsOf } from '../cash/combo-contents';
import { abbreviate } from './abbreviate';
import type { TicketSettings } from './ticket-settings';

/** Adicional na comanda impressa: "+1 LC" (por unidade), unitário e total. */
export interface TicketAddonLine {
  key: string;
  label: string;
  /** Quantos no item todo (por lanche × lanches): com 1, o papel mostra só o total. */
  quantity: number;
  unitPrice: string;
  total: string;
}

/**
 * O combo no papel em duas partes (2026-12-10): o lanche com os adicionais do combo e o resto
 * (a bebida). O pão, o adicional pago e a retirada saem entre elas, porque são do lanche.
 */
export interface TicketBundle {
  main: string[];
  rest: string[];
}

/**
 * Item como sai no papel (pedido do usuário, 2026-10-11). O lanche saía em duas linhas: o nome
 * com a largura toda e, por último, o unitário com os adicionais e o total. Desde 2026-12-17
 * (POS-80, 72 mm) tudo sai numa linha, com o unitário e o total do item, como no pop-up do pedido;
 * no lanche, o pão (sem linha de preço) soma no valor dele. O `layout` só marca o lanche em negrito.
 */
export interface TicketItem {
  key: string;
  layout: 'lanche' | 'inline';
  /** Com 1, o papel mostra só o total; lanche com 2 ou mais leva os valores para baixo do nome. */
  quantity: number;
  /** "3 X Bacon Salada Art": quantidade sem "×", nome abreviado e a marca do artesanal. */
  title: string;
  /** O pão do lanche, abreviado e sem preço (2026-11-08); null = sem escolha. */
  choice: string | null;
  addons: TicketAddonLine[];
  /** "s/ Tomate", com as abreviações da comanda. */
  removals: string[];
  /** Combo aberto (2026-11-21): "1 X Salada", "+1 Ched Fatia", sem valor; vazio fora de combo. */
  bundle: TicketBundle;
  note: string;
  unitPrice: string;
  total: string;
}

function titleOf(row: ItemTreeRow, ticket: TicketSettings): string {
  const name = abbreviate(row.name, ticket.ticketAbbreviations);
  return `${row.quantity} ${nameWithMark({ ...row, name }, ticket.artisanalMark)}`;
}

/**
 * O adicional com a quantidade de cada lanche e o valor da linha toda: 3 lanches com 2 ovos cada
 * saem "+2 ovo", 2,50 e 15,00. De 2026-12-23 a 2026-12-29 saía "+6 ovo", e a chapa lia "+2 Hamb"
 * em 2 lanches como o hambúrguer que cada um já leva. No combo segue a quantidade de todos, como o
 * conteúdo dele logo acima ("10 X Salada" em 5 Combo 2).
 */
function addonLines(
  row: ItemTreeRow,
  ticket: TicketSettings,
  bundle: TicketBundle,
): TicketAddonLine[] {
  const isCombo = bundle.main.length + bundle.rest.length > 0;
  return row.addons.map((addon) => {
    const quantity = addon.perUnit * row.quantity;
    return {
      key: addon.key,
      label: `+${isCombo ? quantity : addon.perUnit} ${abbreviate(addon.name, ticket.ticketAbbreviations)}`,
      quantity,
      unitPrice: addon.unitPrice,
      total: addon.total,
    };
  });
}

/** O lanche com o pão: o pão não tem linha de preço no papel, então soma no unitário. */
function lancheWithBreadPrice(row: ItemTreeRow): string {
  const choiceCents = row.choice ? moneyToCents(row.choice.unitPrice) : 0;
  return centsToMoney(moneyToCents(row.unitPrice) + choiceCents);
}

/**
 * Item do combo como sai embaixo do nome, abreviado e com a quantidade de todos os combos da linha
 * (2026-12-23): "5 Combo 2" com a quantidade por combo ("2 X Salada") escondia os 10 X Salada.
 */
function bundleLineText(
  item: SaleBundleItem,
  combos: number,
  ticket: TicketSettings,
): string {
  const quantity = item.quantity * combos;
  const rules = ticket.ticketAbbreviations;
  return item.addon
    ? `+${quantity} ${abbreviate(withoutAddPrefix(item.name), rules)}`
    : `${quantity} ${abbreviate(item.name, rules)}`;
}

/** Os itens do combo em duas partes: o lanche com os adicionais dele e o resto. */
function bundleTextOf(
  row: ItemTreeRow,
  ticket: TicketSettings,
  menu: SaleMenuItem[],
): TicketBundle {
  const parts = comboPartsOf(menu, row.productId);
  const textOf = (item: SaleBundleItem) =>
    bundleLineText(item, row.quantity, ticket);
  return { main: parts.main.map(textOf), rest: parts.rest.map(textOf) };
}

type TicketItemPrice = Pick<TicketItem, 'layout' | 'unitPrice' | 'total'>;

/** O que sai igual nos dois jeitos: título, pão, adicionais, retiradas, observação e combo. */
function ticketItemText(
  row: ItemTreeRow,
  ticket: TicketSettings,
  addons: TicketAddonLine[],
  bundle: TicketBundle,
): Omit<TicketItem, keyof TicketItemPrice> {
  return {
    key: row.key,
    quantity: row.quantity,
    title: titleOf(row, ticket),
    choice: row.choice
      ? abbreviate(row.choice.name, ticket.ticketAbbreviations)
      : null,
    addons,
    removals: row.removals.map((removal) =>
      abbreviate(removal, ticket.ticketAbbreviations),
    ),
    note: row.note,
    bundle,
  };
}

function ticketItemPrice(
  row: ItemTreeRow,
  bundle: TicketBundle,
): TicketItemPrice {
  // O combo aberto sai como o lanche: em negrito, com os itens embaixo (o valor, desde
  // 2026-12-17, na linha do nome).
  if (!row.lanche && bundle.main.length === 0)
    return { layout: 'inline', unitPrice: row.unitPrice, total: row.total };
  const unitPrice = lancheWithBreadPrice(row);
  return {
    layout: 'lanche',
    unitPrice,
    total: multiplyMoney(unitPrice, row.quantity),
  };
}

function ticketItemOf(
  row: ItemTreeRow,
  ticket: TicketSettings,
  menu: SaleMenuItem[],
): TicketItem {
  const bundle = bundleTextOf(row, ticket, menu);
  const addons = addonLines(row, ticket, bundle);
  return {
    ...ticketItemText(row, ticket, addons, bundle),
    ...ticketItemPrice(row, bundle),
  };
}

/**
 * Os itens da comanda impressa, com as abreviações e a marca de Cadastros → Comanda; o combo sai
 * aberto com os itens do cardápio do dia (`menu`). As contas são só da linha, como no pop-up; o
 * total do pedido continua vindo da API.
 *
 * @example ticketItemsOf(treeOfOrderItems(order.items), ticket, day.menu)[0].title // '3 X Bacon Salada'
 */
export function ticketItemsOf(
  rows: ItemTreeRow[],
  ticket: TicketSettings,
  menu: SaleMenuItem[],
): TicketItem[] {
  return rows.map((row) => ticketItemOf(row, ticket, menu));
}
