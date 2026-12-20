import { Inject, Injectable } from '@nestjs/common';
import {
  OUTSIDE_MARKS_WRITER,
  type OutsideMarksWriter,
} from '../expenses/expenses.api.js';
import { vendorDisplayName } from '../expenses/vendor-display.js';
import { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { DATABASE_CLIENT } from '../prisma/prisma.service.js';
import { listExpensePurchases } from './expense-purchases.js';
import { paidPricesOfLine } from './paid-price.js';
import type { ItemLinkInput } from './item-link-input.js';
import {
  buildLinksMap,
  toInvoiceRowWithAlerts,
} from './prisma-invoice-rows.js';
import { listLinkedPurchases } from './prisma-price-board.js';
import { findSupplyHistories } from './prisma-supply-price-queries.js';
import { assertLinkTargetsExist, upsertItemLink } from './prisma-item-link.js';
import { listLastPrices, listSupplyPrices } from './prisma-supply-prices.js';
import type {
  ExpensePurchaseRow,
  IssuedRange,
  ItemLinkRecord,
  LinkProduct,
  ItemPriceRow,
  OutsideItemsChange,
  OutsideSnapshot,
  ProductPurchase,
  PurchaseInvoiceRow,
  SupplyLastPricesMap,
  SupplyPriceRow,
  VendorSummary,
  LinkedPurchase,
  ItemLinkTag,
} from './purchase-records.js';
import type {
  PurchaseRepository,
  VendorRecord,
} from './purchase-repository.js';

const VENDOR_NAMES = { select: { legalName: true, nickname: true } } as const;

const issuedIn = (range: IssuedRange): Prisma.DateTimeFilter => ({
  gte: range.from,
  lt: range.until,
});

/** Itens fora da lanchonete (2026-10-25): fora de Preços e do Histórico, contados nas Notas. */
const OUTSIDE = { outsideBusiness: true } as const;
const FOR_BUSINESS = { outsideBusiness: false } as const;

const OUTSIDE_SNAPSHOT_SELECT = {
  expenseId: true,
  discount: true,
  businessDiscount: true,
  expense: { select: { amount: true } },
  items: {
    orderBy: { position: 'asc' },
    select: {
      position: true,
      total: true,
      discount: true,
      outsideBusiness: true,
    },
  },
} as const satisfies Prisma.PurchaseInvoiceSelect;

function toOutsideSnapshot(
  invoiceId: number,
  row: Prisma.PurchaseInvoiceGetPayload<{
    select: typeof OUTSIDE_SNAPSHOT_SELECT;
  }>,
): OutsideSnapshot {
  return {
    invoiceId,
    expenseId: row.expenseId,
    expenseAmount: row.expense.amount.toFixed(2),
    discount: row.discount.toFixed(2),
    businessDiscount: row.businessDiscount.toFixed(2),
    items: row.items.map((item) => ({
      ...item,
      total: item.total.toFixed(2),
      discount: item.discount.toFixed(2),
    })),
  };
}

const INVOICE_ITEM_SELECT = {
  // O id do item vai para a tela: a entrada no estoque pela nota escolhe os itens por ele.
  id: true,
  position: true,
  code: true,
  description: true,
  quantity: true,
  unit: true,
  unitPrice: true,
  discount: true,
  total: true,
  outsideBusiness: true,
} satisfies Prisma.PurchaseInvoiceItemSelect;

const INVOICE_ROW_SELECT = {
  id: true,
  expenseId: true,
  vendorId: true,
  number: true,
  series: true,
  issuedAt: true,
  amountDue: true,
  stockEnteredAt: true,
  stockEnteredBy: { select: { name: true } },
  vendor: VENDOR_NAMES,
  items: {
    orderBy: { position: 'asc' },
    select: INVOICE_ITEM_SELECT,
  },
  expense: {
    select: { amount: true, closing: { select: { businessDate: true } } },
  },
} satisfies Prisma.PurchaseInvoiceSelect;

type InvoiceRow = Prisma.PurchaseInvoiceGetPayload<{
  select: typeof INVOICE_ROW_SELECT;
}>;

const PRICE_ROW_SELECT = {
  code: true,
  description: true,
  unit: true,
  quantity: true,
  unitPrice: true,
  discount: true,
  position: true,
  invoiceId: true,
  invoice: { select: { issuedAt: true, vendorId: true, vendor: VENDOR_NAMES } },
} satisfies Prisma.PurchaseInvoiceItemSelect;

type PriceRow = Prisma.PurchaseInvoiceItemGetPayload<{
  select: typeof PRICE_ROW_SELECT;
}>;

function toPriceRow(row: PriceRow): ItemPriceRow {
  return {
    vendorId: row.invoice.vendorId,
    vendorName: vendorDisplayName(row.invoice.vendor),
    code: row.code,
    description: row.description,
    unit: row.unit,
    unitPrice: row.unitPrice.toString(),
    paidUnitPrice: paidPricesOfLine(row).paidUnitPrice,
    invoiceId: row.invoiceId,
    position: row.position,
    issuedAt: row.invoice.issuedAt,
  };
}

const HISTORY_SELECT = {
  invoiceId: true,
  description: true,
  quantity: true,
  unit: true,
  unitPrice: true,
  discount: true,
  total: true,
  invoice: { select: { number: true, issuedAt: true } },
} satisfies Prisma.PurchaseInvoiceItemSelect;

type HistoryRow = Prisma.PurchaseInvoiceItemGetPayload<{
  select: typeof HISTORY_SELECT;
}>;

function toPurchase(row: HistoryRow): ProductPurchase {
  return {
    invoiceId: row.invoiceId,
    invoiceNumber: row.invoice.number,
    issuedAt: row.invoice.issuedAt.toISOString(),
    description: row.description,
    quantity: row.quantity.toString(),
    unit: row.unit,
    unitPrice: row.unitPrice.toString(),
    paidUnitPrice: paidPricesOfLine(row).paidUnitPrice,
    total: row.total.toFixed(2),
  };
}

const ZERO = new Prisma.Decimal(0);

/** O "a pagar" da nota menos os itens fora da lanchonete. */
function businessPart(invoice: {
  amountDue: Prisma.Decimal;
  items: { total: Prisma.Decimal }[];
}): Prisma.Decimal {
  return invoice.items.reduce(
    (rest, item) => rest.minus(item.total),
    invoice.amountDue,
  );
}

@Injectable()
export class PrismaPurchaseRepository implements PurchaseRepository {
  constructor(
    @Inject(DATABASE_CLIENT) private readonly prisma: PrismaClient,
    @Inject(OUTSIDE_MARKS_WRITER) private readonly marks: OutsideMarksWriter,
  ) {}

  async listInvoices(range: IssuedRange): Promise<PurchaseInvoiceRow[]> {
    // Compras ignora notas de gastos cancelados (2026-11-08).
    const rows = await this.prisma.purchaseInvoice.findMany({
      where: { issuedAt: issuedIn(range), expense: { canceledAt: null } },
      orderBy: [{ issuedAt: 'desc' }, { id: 'desc' }],
      select: INVOICE_ROW_SELECT,
    });
    if (rows.length === 0) return [];
    const { links, histories } = await this.loadLinksAndHistories(rows);
    return rows.map((row) => toInvoiceRowWithAlerts(row, links, histories));
  }

  listExpensePurchases(range: {
    from: string;
    to: string;
  }): Promise<ExpensePurchaseRow[]> {
    return listExpensePurchases(this.prisma, range);
  }

  async findInvoice(id: number): Promise<PurchaseInvoiceRow | null> {
    const row = await this.prisma.purchaseInvoice.findUnique({
      where: { id, expense: { canceledAt: null } },
      select: INVOICE_ROW_SELECT,
    });
    if (!row) return null;
    const { links, histories } = await this.loadLinksAndHistories([row]);
    return toInvoiceRowWithAlerts(row, links, histories);
  }

  private async loadLinksAndHistories(rows: InvoiceRow[]) {
    const vendorIds = [...new Set(rows.map((r) => r.vendorId))];
    const linkRows = await this.prisma.vendorItemLink.findMany({
      where: { vendorId: { in: vendorIds } },
      include: {
        supply: {
          select: { id: true, name: true, unitCost: true, deductOnSale: true },
        },
      },
    });
    const links = buildLinksMap(linkRows);
    const supplyIds = [...new Set(linkRows.map((l) => l.supplyId))];
    const histories = await findSupplyHistories(this.prisma, supplyIds);
    return { links, histories };
  }

  async listItemPrices(range: IssuedRange): Promise<ItemPriceRow[]> {
    const rows = await this.prisma.purchaseInvoiceItem.findMany({
      where: {
        ...FOR_BUSINESS,
        invoice: { issuedAt: issuedIn(range), expense: { canceledAt: null } },
      },
      select: PRICE_ROW_SELECT,
    });
    return rows.map(toPriceRow);
  }

  listLinkedPurchases(range: IssuedRange): Promise<LinkedPurchase[]> {
    return listLinkedPurchases(this.prisma, range);
  }

  async listProductHistory(
    vendorId: number,
    code: string,
    range: IssuedRange,
  ): Promise<ProductPurchase[]> {
    const rows = await this.prisma.purchaseInvoiceItem.findMany({
      where: {
        ...FOR_BUSINESS,
        code,
        invoice: {
          vendorId,
          issuedAt: issuedIn(range),
          expense: { canceledAt: null },
        },
      },
      orderBy: [{ invoice: { issuedAt: 'desc' } }, { position: 'asc' }],
      select: HISTORY_SELECT,
    });
    return rows.map(toPurchase);
  }

  async listVendors(range: IssuedRange): Promise<VendorSummary[]> {
    const vendors = await this.prisma.vendor.findMany({
      orderBy: { legalName: 'asc' },
      select: {
        id: true,
        cnpjRoot: true,
        legalName: true,
        nickname: true,
        invoices: {
          where: { issuedAt: issuedIn(range), expense: { canceledAt: null } },
          select: {
            amountDue: true,
            items: { where: OUTSIDE, select: { total: true } },
          },
        },
      },
    });
    return vendors.map(({ invoices, ...vendor }) => ({
      ...vendor,
      invoiceCount: invoices.length,
      total: invoices
        .reduce((sum, invoice) => sum.plus(businessPart(invoice)), ZERO)
        .toFixed(2),
    }));
  }

  async updateNickname(
    id: number,
    nickname: string | null,
  ): Promise<VendorRecord> {
    return this.prisma.vendor.update({
      where: { id },
      data: { nickname },
      select: { id: true, cnpjRoot: true, legalName: true, nickname: true },
    });
  }

  async findOutsideSnapshot(
    invoiceId: number,
  ): Promise<OutsideSnapshot | null> {
    const row = await this.prisma.purchaseInvoice.findUnique({
      where: { id: invoiceId, expense: { canceledAt: null } },
      select: OUTSIDE_SNAPSHOT_SELECT,
    });
    return row ? toOutsideSnapshot(invoiceId, row) : null;
  }

  async saveOutsideItems(change: OutsideItemsChange): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.expense.updateMany({
        where: { id: change.expenseId, amount: change.previousAmount },
        data: { amount: change.expenseAmount },
      });
      if (count === 0) return false;
      await this.saveInvoiceMarks(tx, change);
      return true;
    });
  }

  /** Desconto da lanchonete, marcas de fora e, se vieram, os descontos dos itens (2026-12-19). */
  private async saveInvoiceMarks(
    tx: Prisma.TransactionClient,
    change: OutsideItemsChange,
  ): Promise<void> {
    const items = { invoiceId: change.invoiceId };
    await tx.purchaseInvoice.update({
      where: { id: change.invoiceId },
      data: { businessDiscount: change.businessDiscount },
    });
    await this.marks.replace(tx, items, change.positions);
    if (change.itemDiscounts)
      await this.marks.replaceDiscounts(tx, items, change.itemDiscounts);
  }

  async saveItemLink(
    userId: number,
    input: ItemLinkInput,
  ): Promise<ItemLinkRecord> {
    await assertLinkTargetsExist(this.prisma, input);
    return upsertItemLink(this.prisma, userId, input);
  }

  async listLinkProducts(): Promise<LinkProduct[]> {
    const rows = await this.prisma.vendorItemLink.findMany({
      where: { productName: { not: null } },
      distinct: ['supplyId', 'productName'],
      orderBy: [{ productName: 'asc' }, { supplyId: 'asc' }],
      select: { supplyId: true, productName: true },
    });
    return rows.map((r) => ({
      supplyId: r.supplyId,
      productName: r.productName!,
    }));
  }

  async listItemLinkTags(): Promise<ItemLinkTag[]> {
    const rows = await this.prisma.vendorItemLink.findMany({
      select: {
        vendorId: true,
        code: true,
        productName: true,
        supply: { select: { name: true } },
      },
    });
    return rows.map((r) => ({
      vendorId: r.vendorId,
      code: r.code,
      supplyName: r.supply.name,
      productName: r.productName,
    }));
  }

  async deleteItemLink(vendorId: number, code: string): Promise<boolean> {
    try {
      await this.prisma.vendorItemLink.delete({
        where: { vendorId_code: { vendorId, code } },
      });
      return true;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        return false;
      }
      throw error;
    }
  }

  listSupplyPrices(supplyId: number): Promise<SupplyPriceRow[]> {
    return listSupplyPrices(this.prisma, supplyId);
  }

  listLastPrices(): Promise<SupplyLastPricesMap> {
    return listLastPrices(this.prisma);
  }
}
