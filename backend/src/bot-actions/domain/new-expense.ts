import { BadRequestException } from '@nestjs/common';
import { parseExpense, type ExpenseCommand } from './expense-command.js';
import type { PricedItem } from './item-list.js';
import type { DraftLine, ExpenseDetails } from './expense-draft.js';
import { nightOfDay } from './spoken-day.js';
import { START_TEXT } from './expense-questions.js';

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
 * Junta a resposta de "o que foi?" ao que já se sabia. Com o valor já dito, um número no começo é a quantidade.
 *
 * @example withStart({ ...details, amount: null }, 'gelo 20 no Mercado Exemplo', '2026-12-30').amount // '20.00'
 */
export function withStart(
  details: ExpenseDetails,
  text: string,
  tonight: string,
): ExpenseDetails {
  const word = details.amount === null ? 'gasto' : 'comprei';
  const command = parseExpense(`${word} ${text}`);
  if (!command || command.items[0].name === '')
    throw new BadRequestException(START_TEXT);
  const place = command.place ?? details.place;
  return {
    ...details,
    // O total já dito vale mais do que a soma dos itens.
    lines: command.items
      .map(newLine)
      .map((line) => (details.amount ? { ...line, amount: null } : line)),
    amount: details.amount ?? command.amount,
    discount: command.discount ?? details.discount,
    place,
    placeSettled: place !== null,
    businessDate: command.day
      ? nightOfDay(command.day, tonight)
      : details.businessDate,
  };
}
