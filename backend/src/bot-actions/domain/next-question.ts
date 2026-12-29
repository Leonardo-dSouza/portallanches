import type { AskedField, ExpenseDetails } from './expense-draft.js';
import { needsLineAmounts } from './expense-money.js';

export interface Question {
  field: AskedField;
  /** A linha de que se fala, a partir de 0; só importa em `item` e `quantity`. */
  line: number;
}

/**
 * O que ainda falta perguntar, uma coisa por vez; nulo quando já dá para mostrar o resumo. `sparing` pula o lugar,
 * que é o dispensável, quando a cota de mensagens está acabando.
 *
 * @example nextQuestion({ ...details, amount: null }, false) // { field: 'amount', line: 0 }
 */
export function nextQuestion(
  details: ExpenseDetails,
  sparing: boolean,
): Question | null {
  const { lines, amount, expenseTypeId, placeSettled } = details;
  const unsettled = lines.findIndex(({ settled }) => !settled);
  if (unsettled >= 0) return { field: 'item', line: unsettled };
  const uncounted = lines.findIndex(
    ({ supply, quantity }) => supply !== null && quantity === null,
  );
  if (uncounted >= 0) return { field: 'quantity', line: uncounted };
  if (amount === null || needsLineAmounts(details))
    return { field: 'amount', line: 0 };
  if (expenseTypeId === null) return { field: 'type', line: 0 };
  return placeSettled || sparing ? null : { field: 'place', line: 0 };
}
