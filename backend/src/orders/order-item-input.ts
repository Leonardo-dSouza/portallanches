import { BadRequestException } from '@nestjs/common';
import {
  firstRepeated,
  parseId,
  parseObject,
  parseText,
} from '../common/input-parsers.js';
import {
  assertDistinctProducts,
  parseProductLine,
  type ProductLineInput,
} from '../common/product-lines.js';
import { describeReceived } from '../common/received-value.js';
import { parseItemDiscount } from './discount-input.js';
import type { DiscountRequest } from './order-discount.js';

const MAX_ORDER_LINES = 50;
const MAX_ADDONS_PER_LINE = 10;
const MAX_REMOVALS_PER_LINE = 15;
const MAX_NOTE_LENGTH = 120;
/** Mesmo limite da coluna `order_items.quantity` (CHECK 1 a 99), que guarda o total do adicional. */
const MAX_ROW_QUANTITY = 99;

/** Adicional pedido, com a quantidade **por unidade** do item (2× X Salada + 1 bacon = 2 bacon). */
export type OrderAddonInput = ProductLineInput;

/** Linha pedida: o preço não vem do cliente (o caixa não mexe em preço). */
export interface OrderItemInput extends ProductLineInput {
  /** Texto livre para a comanda ("sem tomate"); não muda o preço. */
  note: string | null;
  /**
   * O item da escolha obrigatória (2026-11-08: o pão do artesanal), 1 por unidade da linha;
   * null = sem escolha. Quem exige é `assertRequiredChoices`, pela categoria do item.
   */
  choiceProductId: number | null;
  addons: OrderAddonInput[];
  /** Insumos tirados do lanche em todas as unidades da linha; não mudam o preço (2026-10-30). */
  removedSupplyIds: number[];
  /** Desconto do item (2026-12-30): ausente mantém o salvo, null tira. */
  discount?: DiscountRequest;
  /**
   * Na edição, a posição (de 1) que a linha tinha no pedido salvo: com duas linhas do mesmo produto
   * e descontos diferentes, diz qual desconto é o dela. Ausente = procura a linha igual.
   */
  savedLine?: number;
}

const isAbsent = (value: unknown) => value === undefined || value === null;

function parseNote(raw: unknown, field: string): string | null {
  if (isAbsent(raw) || (typeof raw === 'string' && raw.trim() === ''))
    return null;
  return parseText(raw, field, MAX_NOTE_LENGTH);
}

function parseAddon(raw: unknown, where: string, parentQuantity: number) {
  const fields = parseObject(raw, where);
  const extras = [
    fields.addons,
    fields.note,
    fields.removedSupplyIds,
    fields.choiceProductId,
    fields.discount,
  ];
  if (extras.some((extra) => extra !== undefined))
    throw new BadRequestException(
      `Campo "${where}" inválido: adicional não leva adicionais, observação, retirada nem escolha, nem desconto (o do item já inclui os adicionais)`,
    );
  const addon = parseProductLine(fields, where);
  if (addon.quantity * parentQuantity <= MAX_ROW_QUANTITY) return addon;
  throw new BadRequestException(
    `Campo "${where}.quantity" inválido: ${addon.quantity} por unidade × ${parentQuantity} = ${addon.quantity * parentQuantity}, esperado total até ${MAX_ROW_QUANTITY}`,
  );
}

function parseAddons(raw: unknown, field: string, parentQuantity: number) {
  if (isAbsent(raw)) return [];
  if (!Array.isArray(raw) || raw.length > MAX_ADDONS_PER_LINE)
    throw new BadRequestException(
      `Campo "${field}" inválido: recebido ${describeReceived(raw)}, esperado lista com até ${MAX_ADDONS_PER_LINE} adicionais { productId, quantity }`,
    );
  const addons = raw.map((a, i) =>
    parseAddon(a, `${field}[${i}]`, parentQuantity),
  );
  assertDistinctProducts(addons, field);
  return addons;
}

function parseRemovedSupplies(raw: unknown, field: string): number[] {
  if (isAbsent(raw)) return [];
  if (!Array.isArray(raw) || raw.length > MAX_REMOVALS_PER_LINE)
    throw new BadRequestException(
      `Campo "${field}" inválido: recebido ${describeReceived(raw)}, esperado lista com até ${MAX_REMOVALS_PER_LINE} ids de insumo`,
    );
  const ids = raw.map((id, i) => parseId(id, `${field}[${i}]`));
  const repeated = firstRepeated(ids);
  if (repeated === undefined) return ids;
  throw new BadRequestException(
    `Campo "${field}" inválido: insumo ${repeated} repetido, esperado cada insumo uma vez`,
  );
}

const parseChoice = (raw: unknown, field: string): number | null =>
  isAbsent(raw) ? null : parseId(raw, field);

/** O desconto do item e, quando ela mantém o salvo, a posição da linha no pedido salvo. */
function parseLineDiscount(
  fields: Record<string, unknown>,
  where: string,
): Pick<OrderItemInput, 'discount' | 'savedLine'> {
  const { discount, savedLine } = fields;
  return {
    ...parseItemDiscount(discount, `${where}.discount`),
    ...(!isAbsent(savedLine) && {
      savedLine: parseId(savedLine, `${where}.savedLine`),
    }),
  };
}

function parseOrderItem(raw: unknown, index: number): OrderItemInput {
  const where = `items[${index}]`;
  const fields = parseObject(raw, where);
  const line = parseProductLine(fields, where);
  const note = parseNote(fields.note, `${where}.note`);
  const addons = parseAddons(fields.addons, `${where}.addons`, line.quantity);
  const removedSupplyIds = parseRemovedSupplies(
    fields.removedSupplyIds,
    `${where}.removedSupplyIds`,
  );
  const choiceProductId = parseChoice(
    fields.choiceProductId,
    `${where}.choiceProductId`,
  );
  return {
    ...line,
    note,
    choiceProductId,
    addons,
    removedSupplyIds,
    ...parseLineDiscount(fields, where),
  };
}

/**
 * Linhas do pedido: produto, quantidade, observação e adicionais (pedido do usuário,
 * 2026-10-09: "X Salada + bacon, sem tomate"). O mesmo produto pode vir em várias linhas.
 *
 * @example parseOrderItems([{ productId: 9, quantity: 1, addons: [{ productId: 33, quantity: 1 }] }])
 */
export function parseOrderItems(raw: unknown): OrderItemInput[] {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > MAX_ORDER_LINES)
    throw new BadRequestException(
      `Campo "items" inválido: recebido ${describeReceived(raw)}, esperado lista de 1 a ${MAX_ORDER_LINES} linhas { productId, quantity, note?, choiceProductId?, addons? }`,
    );
  return raw.map(parseOrderItem);
}

/**
 * Produtos que o pedido usa (linhas e adicionais), sem repetir, para buscar no cardápio.
 *
 * @example productIdsOf(items) // [9, 33, 60]
 */
export function productIdsOf(items: OrderItemInput[]): number[] {
  const ids = items.flatMap((i) => [
    i.productId,
    ...(i.choiceProductId === null ? [] : [i.choiceProductId]),
    ...i.addons.map((a) => a.productId),
  ]);
  return [...new Set(ids)];
}
