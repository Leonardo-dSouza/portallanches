import type { ExpenseDetails } from './expense-draft.js';
import { needsLineAmounts } from './expense-money.js';

export type MissingField =
  'start' | 'amount' | 'amounts' | 'item' | 'quantity' | 'place' | 'type';

/** Tudo o que falta dizer, para caber numa pergunta só. */
export interface Missing {
  fields: MissingField[];
  /** A linha de que falam `item` e `quantity`: com vários itens, a dúvida é de um por vez. */
  line: number;
}

type Check = [MissingField, boolean];

function checksOf(
  details: ExpenseDetails,
  line: number,
  sparing: boolean,
): Check[] {
  const { lines, amount, expenseTypeId, placeSettled } = details;
  const { name, supply, settled, quantity } = lines[line];
  const isBlank = name === '';
  // O tipo sai do último gasto igual; antes de saber o item não dá para saber se falta.
  const isKnown = lines.every((each) => each.settled);
  return [
    ['start', isBlank],
    ['amount', amount === null],
    ['amounts', amount !== null && isKnown && needsLineAmounts(details)],
    ['item', !settled && !isBlank],
    ['quantity', !isBlank && quantity === null && (!settled || !!supply)],
    ['place', !placeSettled && !sparing],
    ['type', isKnown && expenseTypeId === null],
  ];
}

/**
 * O que ainda falta; nulo quando já dá para mostrar o resumo. `sparing` dispensa o lugar, porque a cota de
 * mensagens está acabando.
 *
 * @example missingOf(detailsOf({ amount: null, placeSettled: false }), false)?.fields // ['amount', 'place']
 */
export function missingOf(
  details: ExpenseDetails,
  sparing: boolean,
): Missing | null {
  const { lines } = details;
  const unsure = lines.findIndex(
    ({ settled, supply, quantity }) =>
      !settled || (supply !== null && quantity === null),
  );
  const line = Math.max(unsure, 0);
  const fields = checksOf(details, line, sparing)
    .filter(([, isMissing]) => isMissing)
    .map(([field]) => field);
  return fields.length > 0 ? { fields, line } : null;
}
