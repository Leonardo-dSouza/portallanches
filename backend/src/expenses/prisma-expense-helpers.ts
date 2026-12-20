import { ConflictException } from '@nestjs/common';
import { fromDbDate } from '../common/db-date.js';
import { toCents } from '../common/money.js';
import { fromMilli, toMilli } from '../common/quantity.js';
import { Prisma } from '../generated/prisma/client.js';
import type { PlannedInvoiceStockLot } from '../purchases/invoice-stock-entry.js';
import { unitCostFromPaid } from '../stock/entry-cost.js';
import type { EntryLotWriter } from '../stock/stock.api.js';
import type {
  AttachedInvoice,
  ExpenseInvoiceChange,
  ExpenseInvoiceSummary,
  ExpenseItemRecord,
  ExpenseRecord,
  ResolvedExpenseItem,
} from './expense-repository.js';
import { priceReviewOf } from './item-prices.js';
import {
  refreshInvoiceLotCosts,
  replaceItemDiscounts,
  replaceOutsideMarks,
} from './prisma-outside-marks.js';
import { cnpjRootOf, vendorDisplayName } from './vendor-display.js';

export type Tx = Prisma.TransactionClient;

export const WITH_DETAILS = {
  invoice: {
    select: {
      id: true,
      issuedAt: true,
      amountDue: true,
      paymentLabel: true,
      stockEnteredAt: true,
      discount: true,
      businessDiscount: true,
      vendor: { select: { legalName: true, nickname: true } },
      _count: { select: { items: true } },
      items: {
        select: {
          position: true,
          total: true,
          discount: true,
          outsideBusiness: true,
        },
      },
    },
  },
  items: {
    orderBy: { position: 'asc' },
    include: {
      supply: { select: { name: true, countUnit: true } },
    },
  },
} satisfies Prisma.ExpenseInclude;

export type ExpenseRow = Prisma.ExpenseGetPayload<{
  include: typeof WITH_DETAILS;
}>;

const toDbDate = (key: string | null) =>
  key === null ? null : new Date(`${key}T00:00:00Z`);

function toSummary(
  invoice: NonNullable<ExpenseRow['invoice']>,
): ExpenseInvoiceSummary {
  const outsideItems = invoice.items.filter((item) => item.outsideBusiness);
  const gross = outsideItems.reduce(
    (sum, item) => sum.plus(item.total),
    new Prisma.Decimal(0),
  );
  const outsideDiscount =
    outsideItems.length > 0
      ? invoice.discount.minus(invoice.businessDiscount)
      : new Prisma.Decimal(0);
  return {
    id: invoice.id,
    vendorName: vendorDisplayName(invoice.vendor),
    issuedAt: invoice.issuedAt.toISOString(),
    itemCount: invoice._count.items,
    outsideItemCount: outsideItems.length,
    outsideTotal: gross.minus(outsideDiscount).toFixed(2),
    amountDue: invoice.amountDue.toFixed(2),
    paymentLabel: invoice.paymentLabel,
    stockEnteredAt: invoice.stockEnteredAt?.toISOString() ?? null,
  };
}

function toItemRecord(row: ExpenseRow['items'][number]): ExpenseItemRecord {
  return {
    id: row.id,
    position: row.position,
    supplyId: row.supplyId,
    supplyName: row.supply.name,
    countUnit: row.supply.countUnit,
    typedAmount: fromMilli(toMilli(row.typedAmount.toString())),
    packageName: row.packageName,
    quantity: fromMilli(toMilli(row.quantity.toString())),
    amount: row.amount ? row.amount.toFixed(2) : null,
    expiresOn: row.expiresOn && fromDbDate(row.expiresOn),
    enterStock: row.enterStock,
  };
}

function invoiceItemsOf(
  invoice: NonNullable<ExpenseRow['invoice']>,
): ExpenseRecord['invoiceItems'] {
  return invoice.items.map((item) => ({
    position: item.position,
    total: item.total.toFixed(2),
    discount: item.discount.toFixed(2),
    outsideBusiness: item.outsideBusiness,
  }));
}

export function toExpenseRecord(row: ExpenseRow): ExpenseRecord {
  const items = row.items.map(toItemRecord);
  const amount = row.amount.toFixed(2);
  return {
    id: row.id,
    closingId: row.closingId,
    createdById: row.createdById,
    expenseTypeId: row.expenseTypeId,
    description: row.description,
    amount,
    invoice: row.invoice && toSummary(row.invoice),
    items,
    priceReview: priceReviewOf(
      items.map((i) => i.amount),
      toCents(amount),
    ),
    canceledAt: row.canceledAt,
    canceledById: row.canceledById,
    invoiceDiscount: row.invoice?.discount.toFixed(2),
    invoiceItems: row.invoice ? invoiceItemsOf(row.invoice) : undefined,
  };
}

/**
 * Nota com os itens (os de fora da lanchonete marcados, cada um com o desconto digitado) e o
 * mercado (achado pela raiz do CNPJ ou criado com a razão social).
 */
export function invoiceCreate({
  invoice,
  outsidePositions,
  businessDiscount,
  itemDiscounts,
}: AttachedInvoice): Prisma.PurchaseInvoiceCreateWithoutExpenseInput {
  const { issuerName, items, ...fields } = invoice;
  const cnpjRoot = cnpjRootOf(invoice.issuerCnpj);
  return {
    ...fields,
    businessDiscount,
    vendor: {
      connectOrCreate: {
        where: { cnpjRoot },
        create: { cnpjRoot, legalName: issuerName },
      },
    },
    items: { create: itemsCreate(items, outsidePositions, itemDiscounts) },
  };
}

/** Linhas da nota como vieram, com a marca de fora e o desconto digitado (0,00 sem desconto). */
function itemsCreate(
  items: AttachedInvoice['invoice']['items'],
  outsidePositions: number[],
  itemDiscounts: AttachedInvoice['itemDiscounts'],
): Prisma.PurchaseInvoiceItemCreateWithoutInvoiceInput[] {
  const outside = new Set(outsidePositions);
  const discounts = new Map(itemDiscounts.map((d) => [d.position, d.discount]));
  return items.map((item) => ({
    ...item,
    outsideBusiness: outside.has(item.position),
    discount: discounts.get(item.position) ?? '0.00',
  }));
}

function lotUnitCostOf(item: ResolvedExpenseItem): string | null {
  return item.amount !== null
    ? unitCostFromPaid(item.amount, item.quantity)
    : null;
}

function expenseItemData(
  expenseId: number,
  item: ResolvedExpenseItem,
): Prisma.ExpenseItemUncheckedCreateInput {
  return {
    expenseId,
    position: item.position,
    supplyId: item.supplyId,
    typedAmount: item.typedAmount,
    packageName: item.packageName,
    quantity: item.quantity,
    amount: item.amount,
    expiresOn: toDbDate(item.expiresOn),
    enterStock: item.enterStock,
  };
}

export async function createItemAndLot(
  tx: Tx,
  lots: EntryLotWriter,
  expenseId: number,
  item: ResolvedExpenseItem,
  userId: number,
): Promise<void> {
  const created = await tx.expenseItem.create({
    data: expenseItemData(expenseId, item),
    select: { id: true },
  });
  if (!item.enterStock) return;
  await lots.createEntry(tx, {
    supplyId: item.supplyId,
    quantity: item.quantity,
    expiresOn: item.expiresOn,
    createdById: userId,
    unitCost: lotUnitCostOf(item),
    expenseItemId: created.id,
  });
}

/** Item que já entrou no estoque: só o valor muda, e o custo do lote acompanha. */
async function repriceEnteredItem(
  tx: Tx,
  itemId: number,
  item: ResolvedExpenseItem,
): Promise<void> {
  await tx.expenseItem.update({
    where: { id: itemId },
    data: { amount: item.amount },
  });
  await tx.stockLot.updateMany({
    where: { expenseItemId: itemId },
    data: { unitCost: lotUnitCostOf(item) },
  });
}

export async function syncItemsOnUpdate(
  tx: Tx,
  lots: EntryLotWriter,
  expenseId: number,
  items: ResolvedExpenseItem[],
  userId: number,
): Promise<void> {
  const entered = await tx.expenseItem.findMany({
    where: { expenseId, enterStock: true },
    select: { id: true, position: true },
  });
  const enteredByPos = new Map(entered.map((e) => [e.position, e.id]));
  await tx.expenseItem.deleteMany({ where: { expenseId, enterStock: false } });
  for (const item of items) {
    const existingId = enteredByPos.get(item.position);
    if (existingId !== undefined)
      await repriceEnteredItem(tx, existingId, item);
    else await createItemAndLot(tx, lots, expenseId, item, userId);
  }
}

/** Marca a nota como lançada no estoque; 409 se outra gravação lançou antes. */
async function markInvoiceEntered(
  tx: Tx,
  expenseId: number,
  userId: number,
): Promise<void> {
  const marked = await tx.purchaseInvoice.updateMany({
    where: { expenseId, stockEnteredAt: null },
    data: { stockEnteredAt: new Date(), stockEnteredById: userId },
  });
  if (marked.count > 0) return;
  throw new ConflictException(
    `Nota fiscal do gasto #${expenseId} já foi lançada no estoque`,
  );
}

async function invoiceItemIdsByPosition(
  tx: Tx,
  expenseId: number,
): Promise<Map<number, number>> {
  const invoice = await tx.purchaseInvoice.findUniqueOrThrow({
    where: { expenseId },
    select: { items: { select: { id: true, position: true } } },
  });
  return new Map(invoice.items.map((i) => [i.position, i.id]));
}

export async function enterInvoiceLots(
  tx: Tx,
  writer: EntryLotWriter,
  expenseId: number,
  lots: PlannedInvoiceStockLot[],
  userId: number,
): Promise<void> {
  if (lots.length === 0) return;
  await markInvoiceEntered(tx, expenseId, userId);
  const itemByPos = await invoiceItemIdsByPosition(tx, expenseId);
  for (const lot of lots) {
    await writer.createEntry(tx, {
      supplyId: lot.supplyId,
      quantity: lot.quantity,
      expiresOn: lot.expiresOn,
      createdById: userId,
      unitCost: lot.unitCost,
      invoiceItemId: itemByPos.get(lot.position) ?? null,
    });
  }
}

async function applyKeptInvoice(
  tx: Tx,
  expenseId: number,
  change: Extract<ExpenseInvoiceChange, { kind: 'keep' }>,
): Promise<void> {
  // Desconto da lanchonete editado com a nota mantida (2026-11-08, card 3).
  if (change.businessDiscount !== undefined) {
    await tx.purchaseInvoice.update({
      where: { expenseId },
      data: { businessDiscount: change.businessDiscount },
    });
  }
  if (change.outsidePositions) {
    await replaceOutsideMarks(
      tx,
      { invoice: { expenseId } },
      change.outsidePositions,
    );
  }
  if (change.itemDiscounts)
    await applyKeptDiscounts(tx, expenseId, change.itemDiscounts);
}

/** Descontos novos dos itens e o custo dos lotes já lançados deles (2026-12-19). */
async function applyKeptDiscounts(
  tx: Tx,
  expenseId: number,
  discounts: NonNullable<AttachedInvoice['itemDiscounts']>,
): Promise<void> {
  const items = { invoice: { expenseId } };
  await replaceItemDiscounts(tx, items, discounts);
  await refreshInvoiceLotCosts(tx, items);
}

export async function applyInvoiceChange(
  tx: Tx,
  expenseId: number,
  change: ExpenseInvoiceChange,
): Promise<void> {
  if (change.kind === 'keep') return applyKeptInvoice(tx, expenseId, change);
  await tx.purchaseInvoice.deleteMany({ where: { expenseId } });
  if (change.kind === 'attach') {
    await tx.purchaseInvoice.create({
      data: {
        ...invoiceCreate(change),
        expense: { connect: { id: expenseId } },
      },
    });
  }
}
