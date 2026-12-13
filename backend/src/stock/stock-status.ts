import { shiftBusinessDate } from '../closing/business-date.js';
import { fromMilli, toMilli } from '../common/quantity.js';
import type { StockMovementKind } from '../generated/prisma/client.js';
import { sortByExpiry, type LotBalance } from './fefo.js';

/** Validade que vence em até 7 dias já aparece como alerta (decisão do usuário). */
export const EXPIRY_WARNING_DAYS = 7;

export type StockCountStatus = 'COUNTED' | 'NOT_COUNTED' | 'NEEDS_PURCHASE';

export interface StockLastMovement {
  kind: StockMovementKind;
  quantity: string;
  /** Instante ISO do último movimento. */
  at: string;
}

/** Tudo que o banco sabe de um insumo controlado ativo, antes de calcular os alertas. */
export interface SupplySnapshot {
  supplyId: number;
  name: string;
  /** Seção do estoque; null = "Sem seção". */
  sectionId: number | null;
  countUnit: string;
  minStock: string | null;
  /** Só lotes com saldo. */
  lots: LotBalance[];
  lastMovement: StockLastMovement | null;
  /** Vendido além do saldo e ainda não coberto por entrada ou contagem (milésimos). */
  oversoldMilli: number;
}

export interface StockFlags {
  expired: boolean;
  expiringSoon: boolean;
  belowMin: boolean;
  outOfStock: boolean;
  /** Vendeu além do saldo do sistema: "Conferir" até a próxima entrada ou contagem. */
  oversold: boolean;
}

export interface StockItem {
  supplyId: number;
  name: string;
  sectionId: number | null;
  countUnit: string;
  minStock: string | null;
  quantity: string;
  lots: { id: number; remaining: string; expiresOn: string | null }[];
  nextExpiry: string | null;
  lastMovement: StockLastMovement | null;
  /** Quanto foi vendido além do saldo (unidade de contagem); null = nada. */
  oversold: string | null;
  flags: StockFlags;
}

function flagsOf(
  snapshot: SupplySnapshot,
  quantityMilli: number,
  nextExpiry: string | null,
  today: string,
): StockFlags {
  const warnUntil = shiftBusinessDate(today, EXPIRY_WARNING_DAYS);
  const { minStock } = snapshot;
  return {
    expired: nextExpiry !== null && nextExpiry < today,
    expiringSoon:
      nextExpiry !== null && nextExpiry >= today && nextExpiry <= warnUntil,
    belowMin: minStock !== null && quantityMilli < toMilli(minStock),
    outOfStock: quantityMilli === 0,
    oversold: snapshot.oversoldMilli > 0,
  };
}

function toLotView(
  lot: SupplySnapshot['lots'][number],
): StockItem['lots'][number] {
  return {
    id: lot.id,
    remaining: fromMilli(lot.remainingMilli),
    expiresOn: lot.expiresOn,
  };
}

/**
 * Saldo, próxima validade e alertas de um insumo na data de negócio `today`.
 *
 * @example buildStockItem(snapshot, '2026-09-25').flags.expiringSoon
 */
export function buildStockItem(
  snapshot: SupplySnapshot,
  today: string,
): StockItem {
  const lots = sortByExpiry(snapshot.lots.filter((l) => l.remainingMilli > 0));
  const quantityMilli = lots.reduce((sum, l) => sum + l.remainingMilli, 0);
  const nextExpiry = lots.find((l) => l.expiresOn !== null)?.expiresOn ?? null;
  return {
    supplyId: snapshot.supplyId,
    name: snapshot.name,
    sectionId: snapshot.sectionId,
    countUnit: snapshot.countUnit,
    minStock: snapshot.minStock,
    quantity: fromMilli(quantityMilli),
    lots: lots.map(toLotView),
    nextExpiry,
    lastMovement: snapshot.lastMovement,
    oversold:
      snapshot.oversoldMilli > 0 ? fromMilli(snapshot.oversoldMilli) : null,
    flags: flagsOf(snapshot, quantityMilli, nextExpiry, today),
  };
}
