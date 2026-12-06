import type { SupplyPriceRecord } from '../api/purchase-types';
import { sumQuantities } from '../api/quantity';

/** Mesma nota, mesmo item e mesmo preço: só muda a posição na nota. Gasto sem nota não tem chave. */
function lineKey(row: SupplyPriceRecord): string | null {
  if (row.source !== 'invoice' || row.invoiceId === null) return null;
  return [row.invoiceId, row.description, row.unit, row.unitPrice].join('|');
}

/**
 * Junta as linhas iguais da mesma nota somando a quantidade, na ordem em que aparecem. O Assaí e o
 * Simpatia lançam cada bandeja de ovo numa linha, e Compras do insumo repetia a linha (2026-12-05).
 *
 * @example mergeSameInvoiceLines([egg, egg, egg]) // [{ ...egg, quantity: '3' }]
 */
export function mergeSameInvoiceLines(
  rows: readonly SupplyPriceRecord[],
): SupplyPriceRecord[] {
  const merged: SupplyPriceRecord[] = [];
  const indexByKey = new Map<string, number>();
  for (const row of rows) {
    const key = lineKey(row);
    const index = key === null ? undefined : indexByKey.get(key);
    if (index === undefined) {
      if (key !== null) indexByKey.set(key, merged.length);
      merged.push(row);
      continue;
    }
    const quantity = sumQuantities([merged[index].quantity, row.quantity]);
    merged[index] = { ...merged[index], quantity };
  }
  return merged;
}
