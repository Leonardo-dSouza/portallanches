import { UnprocessableEntityException } from '@nestjs/common';
import { formatCents, toCents } from '../common/money.js';

/** Como o desconto é dado (card 23, 2026-12-30). `COST` só existe no item. */
export type DiscountKind = 'CLOSE_AT' | 'PERCENT' | 'COST' | 'GIFT';

/** O que o gerente escolheu: valor final, porcentagem ou preço por unidade; null no brinde. */
export interface DiscountChoice {
  kind: DiscountKind;
  value: string | null;
}

/** Onde o desconto cai, em centavos: um item (com o pão e os adicionais) ou o pedido todo. */
export interface DiscountTarget {
  /** Para a mensagem de erro: `"Heineken"` ou `o pedido`. */
  name: string;
  gross: number;
  quantity: number;
  /** Taxa de entrega dentro do "Fechar por R$" do pedido; 0 no item. */
  fee: number;
}

/** O que o cliente ainda paga pelo alvo depois da escolha, em centavos (sem a taxa). */
function finalCents(choice: DiscountChoice, target: DiscountTarget): number {
  const value = toCents(choice.value ?? '0.00');
  if (choice.kind === 'GIFT') return 0;
  if (choice.kind === 'COST') return value * target.quantity;
  if (choice.kind === 'CLOSE_AT') return value - target.fee;
  // `value` aqui é a porcentagem × 100 ("10.00" = 1000).
  return target.gross - Math.round((target.gross * value) / 10_000);
}

function assertReduces(
  final: number,
  choice: DiscountChoice,
  target: DiscountTarget,
): void {
  if (final >= 0 && final < target.gross) return;
  const fee =
    target.fee > 0
      ? ` (taxa de entrega ${formatCents(target.fee)} fora do desconto)`
      : '';
  const received = `${choice.kind} ${choice.value ?? 'sem valor'}`;
  throw new UnprocessableEntityException(
    `Desconto em ${target.name} não diminui o preço: recebido ${received}, esperado valor final de 0.00 a menor que ${formatCents(target.gross)}${fee}`,
  );
}

/**
 * Quanto a escolha tira do alvo, em centavos. Escolha que não diminui o preço (custo igual ou
 * maior que o de venda, por exemplo) é recusada: seria um desconto que não existe.
 *
 * @example discountCents({ kind: 'PERCENT', value: '10.00' }, { name: '"Skol"', gross: 8400, quantity: 12, fee: 0 }) // 840
 */
export function discountCents(
  choice: DiscountChoice,
  target: DiscountTarget,
): number {
  const final = finalCents(choice, target);
  assertReduces(final, choice, target);
  return target.gross - final;
}

/**
 * Reparte `total` na proporção dos pesos, em centavos inteiros: o que sobra do arredondamento vai
 * para as maiores frações. Com `total` até a soma dos pesos, nenhuma parte passa do peso dela.
 *
 * @example spreadCents(10, [100, 100, 100]) // [4, 3, 3]
 */
export function spreadCents(total: number, weights: number[]): number[] {
  const sum = weights.reduce((acc, weight) => acc + weight, 0);
  if (total === 0 || sum === 0) return weights.map(() => 0);
  const shares = weights.map((weight) => Math.floor((total * weight) / sum));
  const left = total - shares.reduce((acc, share) => acc + share, 0);
  const byFraction = weights
    .map((weight, index) => ({ index, fraction: (total * weight) % sum }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (const { index } of byFraction.slice(0, left)) shares[index] += 1;
  return shares;
}
