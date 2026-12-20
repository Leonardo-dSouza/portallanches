import { UnprocessableEntityException } from '@nestjs/common';
import {
  baseUnitCostOn,
  type UnitCostHistoryPoint,
} from '../costs/base-on-date.js';
import type { ItemLinkInput } from './item-link-input.js';
import { priceAlert } from './price-alert.js';
import type {
  ExpensePurchaseRow,
  IssuedRange,
  ItemLinkRecord,
  LinkProduct,
  ItemPriceRow,
  OutsideItemsChange,
  OutsideSnapshot,
  ProductPurchase,
  PurchaseInvoiceItemRow,
  PurchaseInvoiceRow,
  SupplyLastPrice,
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

const inRange = (issuedAt: Date, range: IssuedRange) =>
  issuedAt >= range.from && issuedAt < range.until;

export interface FakeSupply {
  id: number;
  name: string;
  unitCost: string | null;
  deductOnSale: boolean;
}

/** Compras em memória para testes do serviço e controller. */
export class FakePurchaseRepository implements PurchaseRepository {
  private nextLinkId = 1;
  readonly prices: ItemPriceRow[] = [];
  readonly nicknames = new Map<number, string | null>();
  readonly historyQueries: { vendorId: number; code: string }[] = [];
  readonly snapshots = new Map<number, OutsideSnapshot>();
  readonly savedOutside: OutsideItemsChange[] = [];
  readonly vendors = new Map<number, VendorRecord>();
  readonly supplies = new Map<number, FakeSupply>();
  readonly links = new Map<string, ItemLinkRecord>();
  readonly linkedPurchases: LinkedPurchase[] = [];
  readonly linkedRanges: IssuedRange[] = [];
  readonly supplyCostHistories = new Map<number, UnitCostHistoryPoint[]>();
  readonly invoices = new Map<number, PurchaseInvoiceRow>();
  readonly expensePurchases: ExpensePurchaseRow[] = [];
  readonly supplyPrices = new Map<number, SupplyPriceRow[]>();
  readonly lastPricesMap = new Map<number, SupplyLastPrice>();

  async listInvoices(range: IssuedRange): Promise<PurchaseInvoiceRow[]> {
    const list = Array.from(this.invoices.values()).filter((row) =>
      inRange(new Date(row.issuedAt), range),
    );
    return list.map((inv) => this.enrichInvoice(inv));
  }

  async listExpensePurchases(range: {
    from: string;
    to: string;
  }): Promise<ExpensePurchaseRow[]> {
    return this.expensePurchases
      .filter(
        (row) => row.businessDate >= range.from && row.businessDate <= range.to,
      )
      .sort(
        (a, b) =>
          b.businessDate.localeCompare(a.businessDate) ||
          b.createdAt.localeCompare(a.createdAt),
      );
  }

  async findInvoice(id: number): Promise<PurchaseInvoiceRow | null> {
    const inv = this.invoices.get(id);
    return inv ? this.enrichInvoice(inv) : null;
  }

  async listLinkedPurchases(range: IssuedRange): Promise<LinkedPurchase[]> {
    this.linkedRanges.push(range);
    return this.linkedPurchases.filter(
      (p) => p.issuedAt >= range.from && p.issuedAt < range.until,
    );
  }

  async listItemPrices(range: IssuedRange): Promise<ItemPriceRow[]> {
    return this.prices.filter((row) => inRange(row.issuedAt, range));
  }

  async listProductHistory(
    vendorId: number,
    code: string,
  ): Promise<ProductPurchase[]> {
    this.historyQueries.push({ vendorId, code });
    return [];
  }

  async listVendors(): Promise<VendorSummary[]> {
    return [];
  }

  async updateNickname(
    id: number,
    nickname: string | null,
  ): Promise<VendorRecord> {
    this.nicknames.set(id, nickname);
    return { id, cnpjRoot: '11222333', legalName: 'MERCADO EXEMPLO', nickname };
  }

  async findOutsideSnapshot(
    invoiceId: number,
  ): Promise<OutsideSnapshot | null> {
    return this.snapshots.get(invoiceId) ?? null;
  }

  async saveOutsideItems(change: OutsideItemsChange): Promise<boolean> {
    const snapshot = this.snapshots.get(change.invoiceId);
    if (snapshot?.expenseAmount !== change.previousAmount) return false;
    this.savedOutside.push(change);
    const outside = new Set(change.positions);
    const discounts = change.itemDiscounts;
    const discountOf = (position: number, stored: string): string =>
      discounts
        ? (discounts.find((d) => d.position === position)?.discount ?? '0.00')
        : stored;
    this.snapshots.set(change.invoiceId, {
      ...snapshot,
      expenseAmount: change.expenseAmount,
      businessDiscount: change.businessDiscount,
      items: snapshot.items.map((item) => ({
        ...item,
        discount: discountOf(item.position, item.discount),
        outsideBusiness: outside.has(item.position),
      })),
    });
    return true;
  }

  async saveItemLink(
    _userId: number,
    input: ItemLinkInput,
  ): Promise<ItemLinkRecord> {
    if (!this.vendors.has(input.vendorId)) {
      throw new UnprocessableEntityException(
        `Mercado ${input.vendorId} não encontrado`,
      );
    }
    if (!this.supplies.has(input.supplyId)) {
      throw new UnprocessableEntityException(
        `Insumo ${input.supplyId} não encontrado`,
      );
    }
    const key = `${input.vendorId}|${input.code}`;
    const existing = this.links.get(key);
    const record: ItemLinkRecord = {
      id: existing?.id ?? this.nextLinkId++,
      vendorId: input.vendorId,
      code: input.code,
      supplyId: input.supplyId,
      baseQuantity: input.baseQuantity,
      label: input.label,
      productName: input.productName,
      unit: input.unit,
    };
    this.links.set(key, record);
    return record;
  }

  async listLinkProducts(): Promise<LinkProduct[]> {
    const seen = new Map<string, LinkProduct>();
    for (const { supplyId, productName } of this.links.values()) {
      if (productName)
        seen.set(`${supplyId}|${productName}`, { supplyId, productName });
    }
    return [...seen.values()].sort((a, b) =>
      a.productName.localeCompare(b.productName),
    );
  }

  async listItemLinkTags(): Promise<ItemLinkTag[]> {
    return [...this.links.values()].map((link) => ({
      vendorId: link.vendorId,
      code: link.code,
      supplyName: this.supplies.get(link.supplyId)?.name ?? '',
      productName: link.productName,
    }));
  }

  async deleteItemLink(vendorId: number, code: string): Promise<boolean> {
    const key = `${vendorId}|${code}`;
    return this.links.delete(key);
  }

  async listSupplyPrices(supplyId: number): Promise<SupplyPriceRow[]> {
    return this.supplyPrices.get(supplyId) ?? [];
  }

  async listLastPrices(): Promise<SupplyLastPricesMap> {
    return Object.fromEntries(this.lastPricesMap.entries());
  }

  private enrichInvoice(inv: PurchaseInvoiceRow): PurchaseInvoiceRow {
    const items = (inv.items ?? []).map((item) =>
      this.enrichItem(inv.vendorId, new Date(inv.issuedAt), item),
    );
    const outsideItemCount = items.filter((i) => i.outsideBusiness).length;
    const aboveBaseCount = items.filter(
      (i) => !i.outsideBusiness && i.alert?.above === true,
    ).length;
    return {
      ...inv,
      stockEnteredAt: inv.stockEnteredAt ?? null,
      stockEnteredByName: inv.stockEnteredByName ?? null,
      items,
      itemCount: items.length,
      outsideItemCount,
      aboveBaseCount,
    };
  }

  private enrichItem(
    vendorId: number,
    issuedAt: Date,
    item: PurchaseInvoiceItemRow,
  ): PurchaseInvoiceItemRow {
    const linkData = this.links.get(`${vendorId}|${item.code}`);
    const supply = linkData ? this.supplies.get(linkData.supplyId) : null;
    const link =
      linkData && supply
        ? {
            supplyId: supply.id,
            supplyName: supply.name,
            baseQuantity: linkData.baseQuantity,
            label: linkData.label,
            productName: linkData.productName,
            deductOnSale: supply.deductOnSale,
            unit: linkData.unit,
          }
        : null;
    if (item.outsideBusiness || !link) {
      return { ...item, link, alert: null };
    }
    const history = this.supplyCostHistories.get(link.supplyId) ?? [];
    const baseCost = baseUnitCostOn(
      history,
      supply?.unitCost ?? null,
      issuedAt,
    );
    const alert = priceAlert(item.unitPrice, link.baseQuantity, baseCost);
    return { ...item, link, alert };
  }
}
