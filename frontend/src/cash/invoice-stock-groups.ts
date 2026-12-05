import type { InvoiceStockCandidate } from '../api/invoice-types';
import { formatQuantity, sumQuantities } from '../api/quantity';
import type { StockConfirmEntry } from './ExpenseStockConfirm';

/** Linhas da nota do mesmo insumo, mostradas como uma só na entrada pelo gasto. */
export interface InvoiceStockGroup {
  supplyId: number;
  supplyName: string;
  countUnit: string;
  /** Soma das linhas, na unidade de contagem. */
  quantity: string;
  /** Posições da nota que o grupo junta, na ordem da nota. */
  positions: number[];
}

/**
 * Junta as linhas da nota do mesmo insumo (o Assaí lista cada garrafa numa linha, 2026-12-05),
 * na ordem em que o insumo aparece primeiro.
 *
 * @example groupStockCandidates([coca(15), coca(16)]) // [{ supplyName: 'Coca-Cola 600ml', quantity: '2', positions: [15, 16], ... }]
 */
export function groupStockCandidates(
  candidates: readonly InvoiceStockCandidate[],
): InvoiceStockGroup[] {
  const groups = new Map<number, InvoiceStockCandidate[]>();
  for (const candidate of candidates) {
    const lines = groups.get(candidate.supplyId) ?? [];
    groups.set(candidate.supplyId, [...lines, candidate]);
  }
  return [...groups.values()].map((lines) => ({
    supplyId: lines[0].supplyId,
    supplyName: lines[0].supplyName,
    countUnit: lines[0].countUnit,
    quantity: sumQuantities(lines.map((line) => line.quantity)),
    positions: lines.map((line) => line.position),
  }));
}

/**
 * Texto da confirmação "Vai entrar no estoque": cada insumo uma vez, com o total.
 *
 * @example stockConfirmLabels([coca(15), coca(16)]) // [{ label: '2 Coca-Cola 600ml' }]
 */
export function stockConfirmLabels(
  chosen: readonly InvoiceStockCandidate[],
): StockConfirmEntry[] {
  return groupStockCandidates(chosen).map((group) => ({
    label: `${formatQuantity(group.quantity)} ${group.supplyName}`,
  }));
}
