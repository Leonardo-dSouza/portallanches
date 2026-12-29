import { BadRequestException } from '@nestjs/common';
import { parseExpense, type ExpenseCommand } from './expense-command.js';
import type { PricedItem } from './item-list.js';
import type { DraftLine, ExpenseDetails } from './expense-draft.js';
import { nightOfDay } from './spoken-day.js';
import { STARTS_IN_NUMBER } from './typed-item.js';
import { yesOrNo } from './yes-no.js';

/** Nada dito ainda: o bot pergunta tudo. */
export const EMPTY_EXPENSE: ExpenseCommand = {
  items: [{ typed: '', name: '', quantity: null, unit: null, amount: null }],
  amount: null,
  amountIs: 'full',
  discount: null,
  place: null,
  day: null,
};

/** O item escrito, ainda sem saber se é um insumo. */
export const newLine = ({
  typed,
  name,
  quantity,
  unit,
  amount,
}: PricedItem): DraftLine => ({
  typed,
  name,
  quantity,
  packageName: unit,
  supply: null,
  settled: false,
  amount,
});

/**
 * O rascunho que nasce do que foi escrito; o que falta fica nulo e vira pergunta.
 *
 * @example newExpense(parseExpense('gasto gelo 20')!, { businessDate: '2026-12-30', closed: false }).amount // '20.00'
 */
export const newExpense = (
  command: ExpenseCommand,
  night: { businessDate: string; closed: boolean },
): ExpenseDetails => ({
  lines: command.items.map(newLine),
  amount: command.amount,
  amountIs: command.amountIs,
  discount: command.discount,
  place: command.place,
  placeSettled: command.place !== null,
  expenseTypeId: null,
  businessDate: night.businessDate,
  nightClosed: night.closed,
  summarized: false,
  asked: null,
});

/**
 * Junta a resposta de "o que foi?" ao que já se sabia. Um número no começo é a quantidade ("6 cocas"). Sem o nome,
 * guarda o resto e a pergunta continua.
 *
 * @example withStart({ ...details, amount: null }, 'gelo 20 no Mercado Exemplo', '2026-12-30').amount // '20.00'
 */
export function withStart(
  details: ExpenseDetails,
  text: string,
  tonight: string,
): ExpenseDetails {
  const { items, amount, discount, place, day } = readStart(details, text);
  return {
    ...details,
    // O total já dito vale mais do que a soma dos itens.
    lines: items
      .map(newLine)
      .map((line) => (details.amount ? { ...line, amount: null } : line)),
    amount: details.amount ?? amount,
    discount: discount ?? details.discount,
    place: place ?? details.place,
    placeSettled: details.placeSettled || place !== null,
    businessDate: day ? nightOfDay(day, tonight) : details.businessDate,
  };
}

function readStart({ amount }: ExpenseDetails, text: string): ExpenseCommand {
  const isCounted = STARTS_COUNTED.test(text.trim());
  const command = parseExpense(
    `${amount || isCounted ? 'comprei' : 'gasto'} ${text}`,
  );
  if (command && saysSomething(command)) return command;
  throw new BadRequestException(`Não entendi "${text.slice(0, 40)}".`);
}

const STARTS_COUNTED = new RegExp(`^${STARTS_IN_NUMBER}`, 'iu');

const saysSomething = ({ items, amount, place }: ExpenseCommand): boolean =>
  (items[0].name !== '' && !yesOrNo(items[0].name)) ||
  amount !== null ||
  place !== null;

/**
 * "paguei 69 no Mercado Exemplo" com uma compra em pergunta é a resposta dela, e não outro lançamento.
 *
 * @example isNameless(parseExpense('paguei 69 reais')!) // true
 */
export const isNameless = ({ items }: ExpenseCommand): boolean =>
  items.every(({ name }) => !/\p{L}{2}/u.test(name));
