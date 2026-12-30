import type { Prisma } from '../generated/prisma/client.js';
import type { DiscountKind } from './discount-math.js';
import type { OrderDiscount } from './order-discount.js';

/** As colunas de `orders` que guardam o desconto. */
interface DiscountRow {
  discount: Prisma.Decimal;
  ownDiscount: Prisma.Decimal;
  discountKind: DiscountKind | null;
  discountReason: string | null;
}

/**
 * O desconto lido do pedido; sem o campo quando a soma é zero (como todo pedido antigo).
 *
 * @example orderDiscountOf(row).discount?.total // '61.06'
 */
export function orderDiscountOf(row: DiscountRow): {
  discount?: OrderDiscount;
} {
  if (row.discount.isZero()) return {};
  const { discountKind: kind, ownDiscount } = row;
  return {
    discount: {
      total: row.discount.toFixed(2),
      own: kind && { kind, amount: ownDiscount.toFixed(2) },
      reason: row.discountReason,
    },
  };
}

/** O desconto pronto para gravar: valores em texto, como o resto do pedido. */
interface DiscountColumns {
  discount: string;
  ownDiscount: string;
  discountKind: DiscountKind | null;
  discountReason: string | null;
}

const NO_DISCOUNT: DiscountColumns = {
  discount: '0.00',
  ownDiscount: '0.00',
  discountKind: null,
  discountReason: null,
};

/**
 * As quatro colunas, sempre presentes: a edição que tira o desconto precisa zerar o que havia.
 *
 * @example orderDiscountColumns(undefined).discount // '0.00'
 */
export function orderDiscountColumns(
  discount: OrderDiscount | undefined,
): DiscountColumns {
  if (!discount) return NO_DISCOUNT;
  const { total, own, reason } = discount;
  return {
    discount: total,
    ownDiscount: own?.amount ?? '0.00',
    discountKind: own?.kind ?? null,
    discountReason: reason,
  };
}
