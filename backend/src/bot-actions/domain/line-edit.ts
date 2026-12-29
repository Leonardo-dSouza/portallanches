import { BadRequestException } from '@nestjs/common';
import type { ExpenseDetails } from './expense-draft.js';
import { sumOf } from './item-list.js';
import { newLine } from './new-expense.js';
import { readItem } from './typed-item.js';

/**
 * Troca o item de uma linha pelo que a pessoa escreveu. Só com o nome, a quantidade já dita continua valendo, se
 * servir para o item novo.
 *
 * @example withTypedItem(details, 0, 'pão de hot dog').lines[0].name // 'pão de hot dog'
 */
export function withTypedItem(
  details: ExpenseDetails,
  index: number,
  text: string,
): ExpenseDetails {
  const { amount, quantity, packageName } = details.lines[index];
  const typed = newLine({ ...readItem(text), amount });
  if (typed.name === '')
    throw new BadRequestException(`Não entendi "${text.slice(0, 40)}".`);
  const line =
    typed.quantity === null ? { ...typed, quantity, packageName } : typed;
  return { ...details, lines: details.lines.with(index, line) };
}

/**
 * Tira uma linha. Com o valor de cada um, o total cai junto; só com o total, ele continua sendo o que foi pago.
 *
 * @example withoutLine(details, 1).lines.length // uma a menos
 */
export function withoutLine(
  details: ExpenseDetails,
  index: number,
): ExpenseDetails {
  const lines = details.lines.toSpliced(index, 1);
  const each = lines.flatMap(({ amount }) => amount ?? []);
  const amount = each.length === lines.length ? sumOf(each) : details.amount;
  return { ...details, lines, amount };
}
