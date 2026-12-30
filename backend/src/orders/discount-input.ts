import { BadRequestException } from '@nestjs/common';
import {
  parseChoice,
  parseObject,
  parseText,
} from '../common/input-parsers.js';
import { parseMoney } from '../common/money.js';
import { describeReceived } from '../common/received-value.js';
import type { DiscountChoice, DiscountKind } from './discount-math.js';
import type { DiscountRequest } from './order-discount.js';

const ITEM_KINDS: readonly DiscountKind[] = [
  'CLOSE_AT',
  'PERCENT',
  'COST',
  'GIFT',
];
/** Preço de custo é por produto: no pedido todo não teria de quem ser. */
const ORDER_KINDS: readonly DiscountKind[] = ['CLOSE_AT', 'PERCENT', 'GIFT'];

/** Mesmo limite da coluna `orders.discount_reason`. */
const MAX_REASON_LENGTH = 200;

/** Os campos de desconto do pedido no corpo; ausentes = manter o salvo. */
export interface OrderDiscountInput {
  discount?: DiscountRequest;
  discountReason?: string | null;
}

function parsePercent(raw: unknown, field: string): string {
  const percent = parseMoney(raw, field, false);
  if (Number(percent) <= 100) return percent;
  throw new BadRequestException(
    `Campo "${field}" inválido: recebido ${percent}, esperado porcentagem maior que 0 e até 100`,
  );
}

function parseValue(
  kind: DiscountKind,
  raw: unknown,
  field: string,
): string | null {
  if (kind === 'PERCENT') return parsePercent(raw, field);
  if (kind !== 'GIFT') return parseMoney(raw, field, false);
  if (raw === undefined || raw === null) return null;
  throw new BadRequestException(
    `Campo "${field}" inválido: recebido ${describeReceived(raw)}, esperado omitir (brinde não tem valor)`,
  );
}

function parseDiscountChoice(
  raw: unknown,
  field: string,
  kinds: readonly DiscountKind[],
): DiscountChoice | null {
  if (raw === null) return null;
  const fields = parseObject(raw, field);
  const kind = parseChoice(fields.kind, `${field}.kind`, kinds);
  return { kind, value: parseValue(kind, fields.value, `${field}.value`) };
}

/**
 * O desconto de um item: sem o campo, nada (a edição mantém o salvo); null tira.
 *
 * @example parseItemDiscount({ kind: 'COST', value: 5.49 }, 'items[0].discount') // { discount: { kind: 'COST', value: '5.49' } }
 */
export function parseItemDiscount(
  raw: unknown,
  field: string,
): { discount?: DiscountRequest } {
  if (raw === undefined) return {};
  return { discount: parseDiscountChoice(raw, field, ITEM_KINDS) };
}

function parseReason(raw: unknown): string | null {
  if (raw === null || (typeof raw === 'string' && raw.trim() === ''))
    return null;
  return parseText(raw, 'discountReason', MAX_REASON_LENGTH);
}

/**
 * O desconto do pedido todo e o motivo, só os campos que vieram.
 *
 * @example parseOrderDiscount({ discount: { kind: 'GIFT' }, discountReason: 'amigo' }).discountReason // 'amigo'
 */
export function parseOrderDiscount(
  fields: Record<string, unknown>,
): OrderDiscountInput {
  const { discount, discountReason } = fields;
  return {
    ...(discount !== undefined && {
      discount: parseDiscountChoice(discount, 'discount', ORDER_KINDS),
    }),
    ...(discountReason !== undefined && {
      discountReason: parseReason(discountReason),
    }),
  };
}
