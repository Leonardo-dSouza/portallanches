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

/** Centavos como a pessoa lê. */
export const brlCents = (cents: number): string => brl(formatCents(cents));

/**
 * Lança 400 com valor zero, alto demais, ou desconto que come o valor inteiro. Sem valor ainda, nada a conferir.
 *
 * @example assertMoneyFits({ amount: '35.00', amountIs: 'full', discount: '100.00' }) // lança: O desconto precisa …
 */
export function assertMoneyFits(money: Money): void {
  if (money.amount === null) return;
  if (centsOf(money.amount) === 0)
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
