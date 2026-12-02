import { BadRequestException } from '@nestjs/common';
import {
  firstRepeated,
  parseChoice,
  parseId,
  parseObject,
} from '../common/input-parsers.js';
import { parseQuantity } from '../common/quantity.js';
import { describeReceived } from '../common/received-value.js';
import type { StockCountStatus } from './stock-status.js';

const COUNT_STATUSES: readonly StockCountStatus[] = [
  'COUNTED',
  'NOT_COUNTED',
  'NEEDS_PURCHASE',
];
const MAX_COUNT_ITEMS = 500;

export interface StockCountItemInput {
  supplyId: number;
  status: StockCountStatus;
  /** Só em COUNTED (zero vale: acabou). */
  quantity: string | null;
}

function parseCountItem(raw: unknown, index: number): StockCountItemInput {
  const fields = parseObject(raw, `contagem ${index + 1}`);
  const status = parseChoice(
    fields.status,
    `items[${index}].status`,
    COUNT_STATUSES,
  );
  const supplyId = parseId(fields.supplyId, `items[${index}].supplyId`);
  if (status !== 'COUNTED') return { supplyId, status, quantity: null };
  const quantity = parseQuantity(
    fields.quantity,
    `items[${index}].quantity`,
    true,
  );
  return { supplyId, status, quantity };
}

function assertDistinctSupplies(items: StockCountItemInput[]): void {
  const ids = items.map((item) => item.supplyId);
  const repeated = firstRepeated(ids);
  if (repeated === undefined) return;
  throw new BadRequestException(
    `Insumo ${repeated} aparece mais de uma vez na contagem: esperado um resultado por insumo`,
  );
}

/**
 * Sessão de contagem: um resultado por insumo contado.
 *
 * @example parseStockCountInput({ items: [{ supplyId: 3, status: 'COUNTED', quantity: 8 }] })
 */
export function parseStockCountInput(body: unknown): StockCountItemInput[] {
  const { items } = parseObject(body, 'contagem');
  if (
    !Array.isArray(items) ||
    items.length === 0 ||
    items.length > MAX_COUNT_ITEMS
  )
    throw new BadRequestException(
      `Campo "items" inválido: recebido ${describeReceived(items)}, esperado lista com 1 a ${MAX_COUNT_ITEMS} insumos`,
    );
  const parsed = items.map(parseCountItem);
  assertDistinctSupplies(parsed);
  return parsed;
}
