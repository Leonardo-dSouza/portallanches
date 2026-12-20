import { BadRequestException } from '@nestjs/common';
import {
  assertNoRepeatedPosition,
  MAX_POSITIONS,
  parseBoundedList,
  parseId,
  parseObject,
} from '../common/input-parsers.js';
import { parseMoney } from '../common/money.js';
import { describeReceived } from '../common/received-value.js';
import type { ItemDiscount } from './outside-items.js';

function parseItemDiscount(
  raw: unknown,
  field: string,
  index: number,
): ItemDiscount {
  const entry = `${field}[${index}]`;
  const { position, discount } = parseObject(
    raw,
    `${entry} (posição e desconto)`,
  );
  return {
    position: parseId(position, `${entry}.position`),
    discount: parseMoney(discount, `${entry}.discount`, true),
  };
}

/**
 * Descontos dos itens da nota no corpo (2026-12-19): `[{ position, discount }]`, cada posição uma
 * vez, desconto em R$ com 2 casas. A lista troca todos os descontos da nota.
 *
 * @example parseItemDiscounts([{ position: 2, discount: '2.16' }], 'itemDiscounts') // [{ position: 2, discount: '2.16' }]
 */
export function parseItemDiscounts(
  raw: unknown,
  field: string,
): ItemDiscount[] {
  const list = parseBoundedList(raw, field, 0, MAX_POSITIONS);
  const parsed = list.map((value, index) =>
    parseItemDiscount(value, field, index),
  );
  assertNoRepeatedPosition(
    parsed.map((d) => d.position),
    field,
  );
  return parsed;
}

/**
 * Desconto de item num gasto sem nota (nenhuma lida, ou a nota sendo tirada) é erro do pedido.
 *
 * @example assertNoInvoiceDiscounts([]) // ok
 */
export function assertNoInvoiceDiscounts(
  discounts: ItemDiscount[] | undefined,
): void {
  if (!discounts?.length) return;
  throw new BadRequestException(
    `Campo "itemDiscounts" sem nota: recebido ${describeReceived(discounts)}, esperado nenhum desconto de item num gasto sem nota fiscal`,
  );
}
