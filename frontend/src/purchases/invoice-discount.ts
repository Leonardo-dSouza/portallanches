import { formatMoney, moneyToCents, toApiMoney } from '../api/money';
import type { Money } from '../api/types';

/** O resultado de conferir o desconto digitado: o valor da API ou o aviso. */
export type DiscountCheck =
  { problem: null; parsed: Money } | { problem: string; parsed: null };

/**
 * Confere o desconto digitado de um item (2026-12-19): vazio vale 0; até o total do item. A
 * vírgula no fim ("2,") vale o inteiro: o campo confere a cada tecla e não pisca o aviso.
 *
 * @example checkItemDiscount('2,16', { total: '42.90' }) // { problem: null, parsed: '2.16' }
 */
export function checkItemDiscount(
  typed: string,
  item: { total: Money },
): DiscountCheck {
  const text = typed.trim().replace(/[.,]$/, '');
  if (text === '') return { problem: null, parsed: '0.00' };
  const parsed = toApiMoney(text);
  if (parsed === null)
    return { problem: 'Valor inválido para o desconto', parsed: null };
  if (moneyToCents(parsed) <= moneyToCents(item.total))
    return { problem: null, parsed };
  const problem = `Desconto maior que o total do item (${formatMoney(item.total)})`;
  return { problem, parsed: null };
}
