import { fromMilli, toMilli } from '../common/quantity.js';
import { paidLotUnitCost, paidUnitPriceOf } from '../purchases/paid-price.js';
import { settleOversales } from '../stock/oversale.js';
import type { StoredInvoice } from './expense-support-fakes.fixture.js';

export interface FakeExpenseLot {
  id: number;
  supplyId: number;
  expenseItemId: number | null;
  invoiceItemId: number | null;
  quantity: string;
  remaining: string;
  expiresOn: string | null;
  unitCost: string | null;
  reversedAt: Date | null;
}

export interface FakeExpenseMovement {
  lotId: number;
  supplyId: number;
  kind: 'ENTRY' | 'SALE' | 'REVERSAL';
  quantity: string;
  createdById: number;
}

/** O que entra num lote novo: de um item digitado ou de um item da nota. */
export type FakeLotEntry = Omit<
  FakeExpenseLot,
  'id' | 'remaining' | 'reversedAt'
>;

/**
 * Lotes, movimentos e venda além do saldo dos gastos em memória, como `prisma-expense-lots.ts`
 * e a entrada que quita o oversale. Saiu de `expense-fakes.fixture.ts` (2026-12-02, passou de
 * 700 linhas).
 *
 * @example new FakeExpenseStock().enterLot({ supplyId: 10, quantity: '48', … }, 2)
 */
export class FakeExpenseStock {
  readonly lots: FakeExpenseLot[] = [];
  readonly movements: FakeExpenseMovement[] = [];
  readonly oversales: { supplyId: number; quantity: string }[] = [];
  private nextLotId = 1;

  /** Lote novo com o movimento ENTRY; quita primeiro a venda além do saldo do insumo. */
  enterLot(entry: FakeLotEntry, userId: number): FakeExpenseLot {
    const lot: FakeExpenseLot = {
      ...entry,
      id: this.nextLotId++,
      remaining: entry.quantity,
      reversedAt: null,
    };
    this.lots.push(lot);
    this.move(lot, 'ENTRY', entry.quantity, userId);
    this.settleOversalesForLot(lot, userId);
    return lot;
  }

  /** Cancelamento: zera o saldo dos lotes do gasto (`isOwn`), com `reversedAt = at`. */
  reverse(
    isOwn: (lot: FakeExpenseLot) => boolean,
    canceledById: number,
    at: Date,
  ): void {
    for (const lot of this.lots) {
      if (!isOwn(lot) || toMilli(lot.remaining) <= 0) continue;
      const quantity = lot.remaining;
      lot.remaining = '0';
      lot.reversedAt = at;
      this.move(lot, 'REVERSAL', `-${quantity}`, canceledById);
    }
  }

  /** Como `refreshInvoiceLotCosts`: lote não estornado dos itens da nota segue o desconto gravado. */
  refreshInvoiceLotCosts(stored: StoredInvoice): void {
    const positionOf = new Map(
      [...stored.itemIds].map(([position, id]) => [id, position]),
    );
    for (const lot of this.lots) {
      const position = positionOf.get(lot.invoiceItemId ?? 0);
      const item = stored.invoice.items.find((i) => i.position === position);
      if (!item || lot.reversedAt) continue;
      const discount = stored.discounts.get(item.position) ?? '0.00';
      const paid = paidUnitPriceOf(item.unitPrice, item.quantity, discount);
      lot.unitCost = paidLotUnitCost(paid, item.quantity, lot.quantity);
    }
  }

  /** Restauração: devolve só os lotes daquele cancelamento (`reversedAt` = `canceledAt`). */
  restore(canceledAt: Date, restoredById: number): void {
    for (const lot of this.lots) {
      if (lot.reversedAt?.getTime() !== canceledAt.getTime()) continue;
      const reversal = this.movements.findLast(
        (m) => m.lotId === lot.id && m.kind === 'REVERSAL',
      );
      if (!reversal) continue;
      const quantity = reversal.quantity.replace('-', '');
      lot.remaining = fromMilli(toMilli(lot.remaining) + toMilli(quantity));
      lot.reversedAt = null;
      this.move(lot, 'ENTRY', quantity, restoredById);
    }
  }

  private move(
    lot: FakeExpenseLot,
    kind: FakeExpenseMovement['kind'],
    quantity: string,
    createdById: number,
  ): void {
    this.movements.push({
      lotId: lot.id,
      supplyId: lot.supplyId,
      kind,
      quantity,
      createdById,
    });
  }

  private settleOversalesForLot(lot: FakeExpenseLot, userId: number): void {
    const pending = this.oversales
      .map((o, idx) => ({
        id: idx,
        supplyId: o.supplyId,
        milli: toMilli(o.quantity),
      }))
      .filter((o) => o.supplyId === lot.supplyId);
    for (const cover of settleOversales(pending, toMilli(lot.remaining))) {
      lot.remaining = fromMilli(toMilli(lot.remaining) - cover.milli);
      this.move(lot, 'SALE', `-${fromMilli(cover.milli)}`, userId);
      this.oversales[cover.id].quantity = fromMilli(cover.leftMilli);
    }
    for (let i = this.oversales.length - 1; i >= 0; i--) {
      if (toMilli(this.oversales[i].quantity) === 0)
        this.oversales.splice(i, 1);
    }
  }
}
