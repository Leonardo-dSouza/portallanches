import { Inject, Injectable } from '@nestjs/common';
import { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { DATABASE_CLIENT } from '../prisma/prisma.service.js';
import type {
  InvoiceSupplyLink,
  PlannedInvoiceStockLot,
} from '../purchases/invoice-stock-entry.js';
import { unitCostFromPaid } from '../stock/entry-cost.js';
import type {
  ExpenseEventInput,
  ExpenseEventRecord,
} from './expense-events.js';
import type {
  AttachedInvoice,
  ExpenseData,
  ExpenseInvoiceChange,
  ExpenseRecord,
  ExpenseRepository,
  ExpenseSupply,
  InvoiceStockTargetData,
  ResolvedExpenseItem,
} from './expense-repository.js';
import {
  restoreExpenseLots,
  reverseExpenseLots,
} from './prisma-expense-lots.js';
import {
  listExpenseEvents,
  writeExpenseEvent,
} from './prisma-expense-events.js';
import {
  WITH_DETAILS,
  applyInvoiceChange,
  createItemAndLot,
  enterInvoiceLots,
  invoiceCreate,
  syncItemsOnUpdate,
  toExpenseRecord,
} from './prisma-expense-helpers.js';

@Injectable()
export class PrismaExpenseRepository implements ExpenseRepository {
  constructor(@Inject(DATABASE_CLIENT) private readonly prisma: PrismaClient) {}

  async findExpenseSupplies(ids: number[]): Promise<ExpenseSupply[]> {
    const rows = await this.prisma.supply.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        name: true,
        countUnit: true,
        active: true,
        deductOnSale: true,
        unitCost: true,
        packages: { select: { name: true, quantity: true } },
      },
    });
    return rows.map((r) => ({
      ...r,
      unitCost: r.unitCost?.toString() ?? null,
      packages: r.packages.map((p) => ({
        name: p.name,
        quantity: p.quantity.toString(),
      })),
    }));
  }

  async findLastSupplyUnitPrices(
    supplyIds: number[],
  ): Promise<ReadonlyMap<number, string>> {
    if (supplyIds.length === 0) return new Map();
    const rows = await this.prisma.expenseItem.findMany({
      where: {
        supplyId: { in: supplyIds },
        amount: { not: null },
        expense: { canceledAt: null },
      },
      orderBy: [{ expense: { createdAt: 'desc' } }, { id: 'desc' }],
      select: { supplyId: true, amount: true, quantity: true },
    });
    const prices = new Map<number, string>();
    for (const row of rows) {
      if (prices.has(row.supplyId) || row.amount === null) continue;
      prices.set(
        row.supplyId,
        unitCostFromPaid(row.amount.toFixed(2), row.quantity.toString()),
      );
    }
    return prices;
  }

  async findInvoiceStockLinks(
    cnpjRoot: string,
    codes: string[],
  ): Promise<InvoiceSupplyLink[]> {
    if (codes.length === 0) return [];
    const rows = await this.prisma.vendorItemLink.findMany({
      where: { vendor: { cnpjRoot }, code: { in: codes } },
      select: {
        code: true,
        supplyId: true,
        baseQuantity: true,
        supply: { select: { name: true, countUnit: true, deductOnSale: true } },
      },
    });
    return rows.map((r) => ({
      code: r.code,
      supplyId: r.supplyId,
      supplyName: r.supply.name,
      countUnit: r.supply.countUnit,
      baseQuantity: r.baseQuantity.toString(),
      deductOnSale: r.supply.deductOnSale,
    }));
  }

  async findInvoiceStockData(
    expenseId: number,
  ): Promise<InvoiceStockTargetData | null> {
    const row = await this.prisma.purchaseInvoice.findUnique({
      where: { expenseId },
      select: {
        id: true,
        stockEnteredAt: true,
        vendor: { select: { cnpjRoot: true } },
        items: {
          orderBy: { position: 'asc' },
          select: {
            position: true,
            code: true,
            quantity: true,
            unitPrice: true,
            outsideBusiness: true,
          },
        },
      },
    });
    if (!row) return null;
    return {
      invoiceId: row.id,
      cnpjRoot: row.vendor.cnpjRoot,
      stockEnteredAt: row.stockEnteredAt,
      items: row.items.map((i) => ({
        position: i.position,
        code: i.code,
        quantity: i.quantity.toString(),
        unitPrice: i.unitPrice.toString(),
        outsideBusiness: i.outsideBusiness,
      })),
    };
  }

  async create(
    closingId: number,
    createdById: number,
    data: ExpenseData,
    invoice: AttachedInvoice | null,
    event?: ExpenseEventInput,
    items: ResolvedExpenseItem[] = [],
    invoiceStockLots: PlannedInvoiceStockLot[] = [],
  ): Promise<ExpenseRecord> {
    return this.prisma.$transaction(async (tx) => {
      const created = await tx.expense.create({
        data: {
          ...data,
          closingId,
          createdById,
          invoice: invoice ? { create: invoiceCreate(invoice) } : undefined,
        },
        select: { id: true },
      });
      for (const item of items) {
        await createItemAndLot(tx, created.id, item, createdById);
      }
      await enterInvoiceLots(tx, created.id, invoiceStockLots, createdById);
      if (event) await writeExpenseEvent(tx, created.id, event);
      const row = await tx.expense.findUniqueOrThrow({
        where: { id: created.id },
        include: WITH_DETAILS,
      });
      return toExpenseRecord(row);
    });
  }

  async findById(id: number): Promise<ExpenseRecord | null> {
    const row = await this.prisma.expense.findUnique({
      where: { id },
      include: WITH_DETAILS,
    });
    return row && toExpenseRecord(row);
  }

  async update(
    id: number,
    data: ExpenseData,
    change: ExpenseInvoiceChange,
    event?: ExpenseEventInput,
    items: ResolvedExpenseItem[] = [],
    userId?: number,
    invoiceStockLots: PlannedInvoiceStockLot[] = [],
  ): Promise<ExpenseRecord> {
    const actorId = userId ?? event?.userId ?? 0;
    return this.prisma.$transaction(async (tx) => {
      await applyInvoiceChange(tx, id, change);
      await syncItemsOnUpdate(tx, id, items, actorId);
      await enterInvoiceLots(tx, id, invoiceStockLots, actorId);
      const record = await this.updateFields(tx, id, data);
      if (event) await writeExpenseEvent(tx, id, event);
      return record;
    });
  }

  async cancel(
    id: number,
    canceledById: number,
    at: Date,
    event: ExpenseEventInput,
  ): Promise<ExpenseRecord> {
    return this.prisma.$transaction(async (tx) => {
      await reverseExpenseLots(tx, id, canceledById, at);
      await writeExpenseEvent(tx, id, event);
      const row = await tx.expense.update({
        where: { id },
        data: { canceledAt: at, canceledById },
        include: WITH_DETAILS,
      });
      return toExpenseRecord(row);
    });
  }

  async restore(id: number, event: ExpenseEventInput): Promise<ExpenseRecord> {
    return this.prisma.$transaction(async (tx) => {
      const { canceledAt } = await tx.expense.findUniqueOrThrow({
        where: { id },
        select: { canceledAt: true },
      });
      if (canceledAt)
        await restoreExpenseLots(tx, id, canceledAt, event.userId);
      await writeExpenseEvent(tx, id, event);
      const row = await tx.expense.update({
        where: { id },
        data: { canceledAt: null, canceledById: null },
        include: WITH_DETAILS,
      });
      return toExpenseRecord(row);
    });
  }

  listEvents(expenseId: number): Promise<ExpenseEventRecord[]> {
    return listExpenseEvents(this.prisma, expenseId);
  }

  async delete(id: number): Promise<void> {
    await this.prisma.expense.delete({ where: { id } });
  }

  async listByClosing(closingId: number): Promise<ExpenseRecord[]> {
    const rows = await this.prisma.expense.findMany({
      where: { closingId },
      orderBy: { id: 'asc' },
      include: WITH_DETAILS,
    });
    return rows.map(toExpenseRecord);
  }

  private async updateFields(
    client: Prisma.TransactionClient,
    id: number,
    data: Prisma.ExpenseUncheckedUpdateInput,
  ): Promise<ExpenseRecord> {
    const row = await client.expense.update({
      where: { id },
      data,
      include: WITH_DETAILS,
    });
    return toExpenseRecord(row);
  }
}
