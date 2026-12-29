import { BadRequestException } from '@nestjs/common';
import { brl } from '../../assistant/domain/card-format.js';
import { formatCents, toCents } from '../../common/money.js';
import type { ExpenseDetails } from './expense-draft.js';

type Money = Pick<ExpenseDetails, 'amount' | 'amountIs' | 'discount'>;

/** Teto da coluna Decimal(10, 2). */
const MAX_CENTS = 99_999_999_99;

const centsOf = (money: string | null): number =>
  money === null ? 0 : toCents(money);

/**
 * O que saiu do bolso, em centavos: é o que vai para o gasto.
 *
 * @example paidCents({ amount: '90.00', amountIs: 'full', discount: '10.00' }) // 8000
 */
export const paidCents = ({ amount, amountIs, discount }: Money): number =>
  amountIs === 'paid' ? centsOf(amount) : centsOf(amount) - centsOf(discount);

/**
 * O valor antes do desconto, em centavos.
 *
 * @example fullCents({ amount: '80.00', amountIs: 'paid', discount: '10.00' }) // 9000
 */
export const fullCents = (money: Money): number =>
  paidCents(money) + centsOf(money.discount);

type Lines = Pick<ExpenseDetails, 'lines'>;

/**
 * Um insumo no meio de itens que não são: só com o total, o custo dele no estoque levaria o dos outros junto.
 *
 * @example needsLineAmounts({ lines: [coca, detergente] }) // true, sem o valor de cada um
 */
export const needsLineAmounts = ({ lines }: Lines): boolean =>
  lines.length > 1 &&
  lines.filter(({ supply }) => supply !== null).length === 1 &&
  lines.some(({ amount }) => amount === null);

/**
 * O pago em cada linha, com o desconto repartido pelo valor delas, em centavos exatos: a soma é sempre o pago.
 * Nulo em todas quando só se sabe o total.
 *
 * @example linePaid({ ...details, discount: '1.00' }) // ['9.67', '19.33'] de linhas de 10,00 e 20,00
 */
export function linePaid(details: ExpenseDetails): (string | null)[] {
  const { lines, amountIs, discount } = details;
  const paid = paidCents(details);
  if (lines.length === 1) return [formatCents(paid)];
  if (lines.some(({ amount }) => amount === null)) return lines.map(() => null);
  const written = lines.map(({ amount }) => centsOf(amount));
  if (amountIs === 'paid' || discount === null) return written.map(formatCents);
  return shared(written, paid).map(formatCents);
}

/** Reparte `total` na proporção dos pesos; o centavo que sobra vai para quem perdeu mais no arredondamento. */
function shared(weights: number[], total: number): number[] {
  const sum = weights.reduce((acc, weight) => acc + weight, 0);
  const exact = weights.map((weight) => BigInt(weight) * BigInt(total));
  const parts = exact.map((share) => Number(share / BigInt(sum)));
  const lost = exact.map((share) => Number(share % BigInt(sum)));
  const left = total - parts.reduce((acc, part) => acc + part, 0);
  const byLoss = lost
    .map((_, index) => index)
    .sort((a, b) => lost[b] - lost[a])
    .slice(0, left);
  return parts.map((part, index) => part + (byLoss.includes(index) ? 1 : 0));
}

/** Centavos como a pessoa lê. */
export const brlCents = (cents: number): string => brl(formatCents(cents));

/**
 * Lança 400 com valor zero, alto demais, ou desconto que come o valor inteiro. Sem valor ainda, nada a conferir.
 *
 * @example assertMoneyFits({ amount: '35.00', amountIs: 'full', discount: '100.00' }) // lança: O desconto precisa …
 */
export function assertMoneyFits(money: Money & Partial<Lines>): void {
  if (money.amount === null) return;
  const each = money.lines?.map(({ amount }) => amount) ?? [];
  if ([money.amount, ...each].includes('0.00'))
    throw new BadRequestException('O valor precisa ser maior que zero.');
  if (fullCents(money) > MAX_CENTS)
    throw new BadRequestException(
      `Valor alto demais: recebi ${brlCents(fullCents(money))}, e o máximo é ${brlCents(MAX_CENTS)}.`,
    );
  if (paidCents(money) <= 0)
    throw new BadRequestException(
      `O desconto precisa ser menor que ${brl(money.amount)}. Mande de novo.`,
    );
}
