import { BadRequestException } from '@nestjs/common';
import { parseBusinessDate } from '../closing/business-date.js';
import {
  parseBoolean,
  parseBoundedList,
  parseId,
  parseObject,
  parseText,
} from '../common/input-parsers.js';
import { parseMoney } from '../common/money.js';
import { parseQuantity } from '../common/quantity.js';
import { describeReceived } from '../common/received-value.js';

const MAX_EXPENSE_ITEMS = 50;
const MAX_PACKAGE_NAME_LENGTH = 20;

/** Item de gasto digitado na API antes de converter embalagem e preencher preços. */
export interface ExpenseItemInput {
  supplyId: number;
  typedAmount: string;
  packageName: string | null;
  expiresOn: string | null;
  enterStock: boolean;
  amount: string | null;
}

const isAbsentOrEmpty = (value: unknown): boolean =>
  value === undefined || value === null || value === '';

function parseExpiresOn(raw: unknown, field: string): string | null {
  if (isAbsentOrEmpty(raw)) return null;
  if (typeof raw === 'string') return parseBusinessDate(raw);
  throw new BadRequestException(
    `Campo "${field}" inválido: recebido ${describeReceived(raw)}, esperado data YYYY-MM-DD`,
  );
}

function parseExpenseItem(raw: unknown, index: number): ExpenseItemInput {
  const fields = parseObject(raw, `item ${index + 1}`);
  const field = (name: string) => `items[${index}].${name}`;
  return {
    supplyId: parseId(fields.supplyId, field('supplyId')),
    typedAmount: parseQuantity(fields.typedAmount, field('typedAmount'), false),
    packageName: isAbsentOrEmpty(fields.packageName)
      ? null
      : parseText(
          fields.packageName,
          field('packageName'),
          MAX_PACKAGE_NAME_LENGTH,
        ),
    expiresOn: parseExpiresOn(fields.expiresOn, field('expiresOn')),
    enterStock:
      fields.enterStock === undefined
        ? false
        : parseBoolean(fields.enterStock, field('enterStock')),
    amount: isAbsentOrEmpty(fields.amount)
      ? null
      : parseMoney(fields.amount, field('amount'), false),
  };
}

/**
 * Valida a lista de itens digitados em um gasto sem nota (0 a 50 itens).
 *
 * @example parseExpenseItemsInput([{ supplyId: 10, typedAmount: 48, enterStock: true }])
 */
export function parseExpenseItemsInput(raw: unknown): ExpenseItemInput[] {
  const list = parseBoundedList(raw, 'items', 0, MAX_EXPENSE_ITEMS);
  return list.map(parseExpenseItem);
}
