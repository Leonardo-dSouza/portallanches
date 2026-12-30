import type { DiscountChoiceInput, OrderInput } from '../api/types';
import type { DraftDiscount } from './draft-discount';
import type { FormDiscount } from './order-discount-totals';

const choiceOf = ({
  kind,
  value,
}: Extract<DraftDiscount, { from: 'typed' }>): DiscountChoiceInput =>
  value === null ? { kind } : { kind, value };

/**
 * O campo `discount` do corpo (do item ou do pedido): a escolha nova vai inteira, o salvo que ficou
 * vai ausente (a API mantém) e, num pedido que já tinha desconto, o que saiu vai `null`.
 *
 * @example discountField({ from: 'typed', kind: 'GIFT', value: null }, false) // { discount: { kind: 'GIFT' } }
 */
export function discountField(
  discount: DraftDiscount | null | undefined,
  savedOrderHadOne: boolean,
): { discount?: DiscountChoiceInput | null } {
  if (discount?.from === 'typed') return { discount: choiceOf(discount) };
  return !discount && savedOrderHadOne ? { discount: null } : {};
}

type DiscountFields = Pick<
  OrderInput,
  'discount' | 'discountReason' | 'discountReleaseId'
>;

/**
 * O desconto do pedido todo, o motivo e a liberação no corpo; vazio na comanda sem desconto.
 *
 * @example orderDiscountFields(undefined) // {}
 */
export function orderDiscountFields(
  discount: FormDiscount | undefined,
): DiscountFields {
  if (!discount) return {};
  const { order, reason, releaseId, saved } = discount;
  const typedReason = reason.trim();
  return {
    ...discountField(order, saved),
    ...((typedReason || saved) && { discountReason: typedReason || null }),
    ...(releaseId && { discountReleaseId: releaseId }),
  };
}
