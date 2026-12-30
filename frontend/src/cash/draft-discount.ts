import { moneyToCents } from '../api/money';
import type { DiscountKind, Money } from '../api/types';

/**
 * Um desconto na comanda aberta (card 23, 2026-12-30): o escolhido agora ou o que o pedido salvo já
 * tinha. O salvo fica congelado em reais; `base` é o que ele cobria (a quantidade do item, ou os
 * centavos que os itens somavam, no do pedido todo).
 */
export type DraftDiscount =
  | { from: 'typed'; kind: DiscountKind; value: Money | null }
  | { from: 'saved'; kind: DiscountKind; amount: Money; base: number };

/** Onde o desconto cai, em centavos: um item (com o pão e os adicionais) ou o pedido todo. */
export interface DiscountedBase {
  gross: number;
  /** Quantidade do item; no pedido todo, o mesmo que `gross`. */
  size: number;
  /** Taxa de entrega dentro do "Fechar por R$" do pedido; 0 no item. */
  fee: number;
}

type TypedDiscount = Extract<DraftDiscount, { from: 'typed' }>;
type SavedDiscount = Extract<DraftDiscount, { from: 'saved' }>;

/** O que o cliente ainda paga pelo alvo (sem a taxa); a mesma conta do `discount-math` da API. */
function finalCents({ kind, value }: TypedDiscount, base: DiscountedBase) {
  const typed = moneyToCents(value ?? '0.00');
  if (kind === 'GIFT') return 0;
  if (kind === 'COST') return typed * base.size;
  if (kind === 'CLOSE_AT') return typed - base.fee;
  // `typed` aqui é a porcentagem × 100 ("10.00" = 1000).
  return base.gross - Math.round((base.gross * typed) / 10_000);
}

/** O salvo diminui na proporção de quanto a base encolheu e nunca aumenta sozinho. */
function keptCents(saved: SavedDiscount, base: DiscountedBase): number {
  const cents = moneyToCents(saved.amount);
  const shrunk = saved.base > 0 && base.size < saved.base;
  const kept = shrunk ? Math.round((cents * base.size) / saved.base) : cents;
  return Math.min(kept, base.gross);
}

/**
 * O desconto escolhido deixou de diminuir o preço (a comanda mudou, ou o custo é maior que a
 * venda): a API recusaria.
 *
 * @example isRefusedDiscount({ from: 'typed', kind: 'CLOSE_AT', value: '50.00' }, { gross: 4000, size: 4000, fee: 0 }) // true
 */
export function isRefusedDiscount(
  discount: DraftDiscount | null | undefined,
  base: DiscountedBase,
): boolean {
  if (discount?.from !== 'typed') return false;
  const final = finalCents(discount, base);
  return final < 0 || final >= base.gross;
}

/**
 * Quanto o desconto tira do alvo agora, em centavos; 0 quando não há ou quando ele não diminui o
 * preço. É a prévia: quem grava a conta é a API.
 *
 * @example draftDiscountCents({ from: 'typed', kind: 'COST', value: '5.49' }, { gross: 7200, size: 6, fee: 0 }) // 3906
 */
export function draftDiscountCents(
  discount: DraftDiscount | null | undefined,
  base: DiscountedBase,
): number {
  if (!discount || isRefusedDiscount(discount, base)) return 0;
  if (discount.from === 'saved') return keptCents(discount, base);
  return base.gross - finalCents(discount, base);
}
