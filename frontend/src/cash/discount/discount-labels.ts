import { centsToMoney, formatMoney } from '../../api/money';
import type { DiscountKind } from '../../api/types';

const PREFIX: Record<DiscountKind, string> = {
  CLOSE_AT: 'Desconto',
  PERCENT: 'Desconto',
  COST: 'Preço de custo',
  GIFT: 'Brinde',
};

/** @example minusMoney(3906) // '−R$ 39,06' */
export const minusMoney = (cents: number): string =>
  `−${formatMoney(centsToMoney(cents))}`;

/**
 * O desconto de um item em poucas palavras, na comanda, na janela e no pop-up do pedido.
 *
 * @example discountNote('COST', 3906) // 'Preço de custo −R$ 39,06'
 */
export const discountNote = (kind: DiscountKind, cents: number): string =>
  `${PREFIX[kind]} ${minusMoney(cents)}`;
