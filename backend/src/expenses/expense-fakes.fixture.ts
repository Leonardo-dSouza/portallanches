import type { SessionUser } from '../auth/session-user.js';
import type { ClosingLookup } from '../closing/closing-lookup.js';
import {
  assertCanEditClosing,
  assertCanSelectDate,
} from '../closing/closing-access.js';
import type { ClosingRecord } from '../closing/closing-repository.js';
import { formatCents, toCents } from '../common/money.js';
import { fromMilli, toMilli } from '../common/quantity.js';
import { FakeNfcePageSource } from '../nfce/nfce-fakes.fixture.js';
import type { NfceInvoice } from '../nfce/nfce-invoice.js';
import { NfceReaderService } from '../nfce/nfce-reader.service.js';
import { unitCostFromPaid } from '../stock/entry-cost.js';
import { settleOversales } from '../stock/oversale.js';
import type {
  InvoiceSupplyLink,
  PlannedInvoiceStockLot,
} from '../purchases/invoice-stock-entry.js';
import type {
  ExpenseEventInput,
  ExpenseEventRecord,
} from './expense-events.js';
import { ExpenseInvoiceReader } from './expense-invoice-reader.js';
import type {
  ExpenseInvoiceDetail,
  ExpenseInvoiceRepository,
  InvoiceSuggestion,
  InvoiceUse,
} from './expense-invoice-repository.js';
import type {
  AttachedInvoice,
  ExpenseData,
  ExpenseInvoiceChange,
  ExpenseItemRecord,
  ExpenseRecord,
  ExpenseRepository,
  ExpenseSupply,
  InvoiceStockTargetData,
  ResolvedExpenseItem,
} from './expense-repository.js';
import { priceReviewOf } from './item-prices.js';
import type { OutsideDecision } from './outside-items.js';
import { cnpjRootOf, vendorDisplayName } from './vendor-display.js';
import type {
  ExpenseTypeData,
  ExpenseTypeRecord,
  ExpenseTypeRepository,
} from './expense-type-repository.js';

export const CAIXA: SessionUser = { id: 2, name: 'caixa', role: 'CAIXA' };
export const ADMIN: SessionUser = { id: 1, name: 'admin', role: 'ADMIN' };
export const TODAY_CLOSING_ID = 10;

interface StoredInvoice {
  id: number;
  expenseId: number;
  invoice: NfceInvoice;
  /** Posições dos itens fora da lanchonete (2026-10-25). */
  outside: Set<number>;
  businessDiscount: string;
  stockEnteredAt: Date | null;
  itemIds: Map<number, number>;
}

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

/**
 * Gastos e notas em memória, com o estado dividido como no banco: a nota fica numa tabela
 * própria (ids a partir de 101, para não se confundir com o id do gasto) e some com o gasto.
 */
export class FakeExpenseRepository
  implements ExpenseRepository, ExpenseInvoiceRepository
{
  readonly records: Omit<ExpenseRecord, 'invoice' | 'items' | 'priceReview'>[] =
    [];
  readonly invoices: StoredInvoice[] = [];
  readonly items: (ExpenseItemRecord & { expenseId: number })[] = [];
  readonly lots: FakeExpenseLot[] = [];
  readonly movements: FakeExpenseMovement[] = [];
  readonly oversales: { supplyId: number; quantity: string }[] = [];
  readonly stockLinks: (InvoiceSupplyLink & { cnpjRoot: string })[] = [];
  readonly supplies: ExpenseSupply[] = [
    {
      id: 10,
      name: 'Pão de Hambúrguer',
      countUnit: 'un',
      active: true,
      deductOnSale: true,
      unitCost: '1.45',
      packages: [{ name: 'pacote', quantity: '12' }],
    },
    {
      id: 11,
      name: 'Pão de Hot Dog',
      countUnit: 'un',
      active: true,
      deductOnSale: true,
      unitCost: '1.44',
      packages: [],
    },
    {
      id: 12,
      name: 'Batata Palito',
      countUnit: 'kg',
      active: true,
      deductOnSale: false,
      unitCost: '11.00',
      packages: [{ name: 'caixa', quantity: '1' }],
    },
    {
      id: 20,
      name: 'Tomate',
      countUnit: 'kg',
      active: true,
      deductOnSale: false,
      unitCost: null,
      packages: [],
    },
  ];
  readonly nicknames = new Map<string, string>();
  readonly events = new Map<number, ExpenseEventRecord[]>();
  private nextInvoiceId = 101;
  private nextInvoiceItemId = 1;
  private nextItemId = 1;
  private nextLotId = 1;

  async findStockLinks(
    cnpjRoot: string,
    codes: string[],
  ): Promise<InvoiceSupplyLink[]> {
    return this.stockLinks.filter(
      (l) => l.cnpjRoot === cnpjRoot && codes.includes(l.code),
    );
  }

  async findInvoiceStockLinks(
    cnpjRoot: string,
    codes: string[],
  ): Promise<InvoiceSupplyLink[]> {
    return this.findStockLinks(cnpjRoot, codes);
  }

  async findInvoiceStockData(
    expenseId: number,
  ): Promise<InvoiceStockTargetData | null> {
    const stored = this.invoices.find((s) => s.expenseId === expenseId);
    if (!stored) return null;
    return {
      invoiceId: stored.id,
      cnpjRoot: cnpjRootOf(stored.invoice.issuerCnpj),
      stockEnteredAt: stored.stockEnteredAt,
      items: stored.invoice.items.map((i) => ({
        position: i.position,
        code: i.code,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        outsideBusiness: stored.outside.has(i.position),
      })),
    };
  }

  async findExpenseSupplies(ids: number[]): Promise<ExpenseSupply[]> {
    return this.supplies.filter((s) => ids.includes(s.id));
  }

  async findLastSupplyUnitPrices(
    supplyIds: number[],
  ): Promise<ReadonlyMap<number, string>> {
    const prices = new Map<number, string>();
    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i];
      if (!supplyIds.includes(item.supplyId) || item.amount === null) continue;
      if (prices.has(item.supplyId)) continue;
      const expense = this.records.find((r) => r.id === item.expenseId);
      if (expense?.canceledAt) continue;
      prices.set(item.supplyId, unitCostFromPaid(item.amount, item.quantity));
    }
    return prices;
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
    const id = this.records.length + 1;
    this.records.push({
      id,
      closingId,
      createdById,
      canceledAt: null,
      canceledById: null,
      ...data,
    });
    if (invoice) this.storeInvoice(id, invoice);
    for (const item of items) this.storeItem(id, item, createdById);
    this.enterInvoiceLots(id, invoiceStockLots, createdById);
    if (event) this.recordEvent(id, event);
    return this.withInvoice(id);
  }

  async findById(id: number): Promise<ExpenseRecord | null> {
    return this.records.some((r) => r.id === id) ? this.withInvoice(id) : null;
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
    const index = this.records.findIndex((r) => r.id === id);
    this.records[index] = { ...this.records[index], ...data };
    this.applyInvoiceChange(id, change);
    this.syncItems(id, items, actorId);
    this.enterInvoiceLots(id, invoiceStockLots, actorId);
    if (event) this.recordEvent(id, event);
    return this.withInvoice(id);
  }

  async cancel(
    id: number,
    canceledById: number,
    at: Date,
    event: ExpenseEventInput,
  ): Promise<ExpenseRecord> {
    this.reverseExpenseLots(id, canceledById, at);
    const index = this.records.findIndex((r) => r.id === id);
    this.records[index] = {
      ...this.records[index],
      canceledAt: at,
      canceledById,
    };
    this.recordEvent(id, event);
    return this.withInvoice(id);
  }

  async restore(id: number, event: ExpenseEventInput): Promise<ExpenseRecord> {
    const index = this.records.findIndex((r) => r.id === id);
    this.records[index] = {
      ...this.records[index],
      canceledAt: null,
      canceledById: null,
    };
    this.recordEvent(id, event);
    return this.withInvoice(id);
  }

  async listEvents(expenseId: number): Promise<ExpenseEventRecord[]> {
    return this.events.get(expenseId) ?? [];
  }

  private storeItem(
    expenseId: number,
    item: ResolvedExpenseItem,
    userId: number,
  ): void {
    const itemId = this.nextItemId++;
    this.items.push({ ...item, id: itemId, expenseId });
    if (!item.enterStock) return;
    const lotId = this.nextLotId++;
    const unitCost =
      item.amount !== null
        ? unitCostFromPaid(item.amount, item.quantity)
        : null;
    const lot: FakeExpenseLot = {
      id: lotId,
      supplyId: item.supplyId,
      expenseItemId: itemId,
      invoiceItemId: null,
      quantity: item.quantity,
      remaining: item.quantity,
      expiresOn: item.expiresOn,
      unitCost,
      reversedAt: null,
    };
    this.lots.push(lot);
    this.movements.push({
      lotId,
      supplyId: item.supplyId,
      kind: 'ENTRY',
      quantity: item.quantity,
      createdById: userId,
    });
    this.settleOversalesForLot(lot, userId);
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
      this.movements.push({
        lotId: lot.id,
        supplyId: lot.supplyId,
        kind: 'SALE',
        quantity: `-${fromMilli(cover.milli)}`,
        createdById: userId,
      });
      this.oversales[cover.id].quantity = fromMilli(cover.leftMilli);
    }
    for (let i = this.oversales.length - 1; i >= 0; i--) {
      if (toMilli(this.oversales[i].quantity) === 0)
        this.oversales.splice(i, 1);
    }
  }

  private syncItems(
    expenseId: number,
    items: ResolvedExpenseItem[],
    userId: number,
  ): void {
    const entered = this.items.filter(
      (i) => i.expenseId === expenseId && i.enterStock,
    );
    const enteredByPos = new Map(entered.map((i) => [i.position, i]));
    for (let i = this.items.length - 1; i >= 0; i--) {
      if (this.items[i].expenseId === expenseId && !this.items[i].enterStock) {
        this.items.splice(i, 1);
      }
    }
    for (const item of items) {
      const existing = enteredByPos.get(item.position);
      if (existing) {
        existing.amount = item.amount;
        const lot = this.lots.find((l) => l.expenseItemId === existing.id);
        if (lot) {
          lot.unitCost =
            item.amount !== null
              ? unitCostFromPaid(item.amount, item.quantity)
              : null;
        }
      } else {
        this.storeItem(expenseId, item, userId);
      }
    }
  }

  private enterInvoiceLots(
    expenseId: number,
    lots: PlannedInvoiceStockLot[],
    userId: number,
  ): void {
    if (lots.length === 0) return;
    const stored = this.invoices.find((s) => s.expenseId === expenseId);
    if (!stored) return;
    stored.stockEnteredAt = new Date();
    for (const planned of lots) {
      const lotId = this.nextLotId++;
      const invoiceItemId = stored.itemIds.get(planned.position) ?? null;
      const lot: FakeExpenseLot = {
        id: lotId,
        supplyId: planned.supplyId,
        expenseItemId: null,
        invoiceItemId,
        quantity: planned.quantity,
        remaining: planned.quantity,
        expiresOn: planned.expiresOn,
        unitCost: planned.unitCost,
        reversedAt: null,
      };
      this.lots.push(lot);
      this.movements.push({
        lotId,
        supplyId: planned.supplyId,
        kind: 'ENTRY',
        quantity: planned.quantity,
        createdById: userId,
      });
      this.settleOversalesForLot(lot, userId);
    }
  }

  private reverseExpenseLots(
    expenseId: number,
    canceledById: number,
    at: Date,
  ): void {
    const itemIds = new Set(
      this.items.filter((i) => i.expenseId === expenseId).map((i) => i.id),
    );
    const stored = this.invoices.find((s) => s.expenseId === expenseId);
    const invoiceItemIds = new Set(stored?.itemIds.values() ?? []);
    for (const lot of this.lots) {
      const fromItem =
        lot.expenseItemId !== null && itemIds.has(lot.expenseItemId);
      const fromInvoice =
        lot.invoiceItemId !== null && invoiceItemIds.has(lot.invoiceItemId);
      if (!fromItem && !fromInvoice) continue;
      if (toMilli(lot.remaining) <= 0) continue;
      const qty = lot.remaining;
      lot.remaining = '0';
      lot.reversedAt = at;
      this.movements.push({
        lotId: lot.id,
        supplyId: lot.supplyId,
        kind: 'REVERSAL',
        quantity: `-${qty}`,
        createdById: canceledById,
      });
    }
  }

  private applyInvoiceChange(id: number, change: ExpenseInvoiceChange): void {
    if (change.kind !== 'keep') this.dropInvoice(id);
    if (change.kind === 'attach') this.storeInvoice(id, change);
    const kept = this.invoices.find((s) => s.expenseId === id);
    if (change.kind === 'keep' && kept) {
      if (change.outsidePositions)
        kept.outside = new Set(change.outsidePositions);
      if (change.businessDiscount !== undefined)
        kept.businessDiscount = change.businessDiscount;
    }
  }

  private recordEvent(expenseId: number, event: ExpenseEventInput): void {
    const list = this.events.get(expenseId) ?? [];
    list.push({
      id: list.length + 1,
      at: new Date(),
      userRole: event.userId === ADMIN.id ? 'ADMIN' : 'CAIXA',
      details: event.details,
    });
    this.events.set(expenseId, list);
  }

  async delete(id: number): Promise<void> {
    this.records.splice(
      this.records.findIndex((r) => r.id === id),
      1,
    );
    this.dropInvoice(id);
  }

  async listByClosing(closingId: number): Promise<ExpenseRecord[]> {
    return this.records
      .filter((r) => r.closingId === closingId)
      .map((r) => this.withInvoice(r.id));
  }

  async findUseByKey(accessKey: string): Promise<InvoiceUse | null> {
    const stored = this.invoices.find((s) => s.invoice.accessKey === accessKey);
    if (!stored) return null;
    const expense = this.records.find((r) => r.id === stored.expenseId);
    return {
      expenseId: stored.expenseId,
      businessDate: closingDate(expense?.closingId ?? 0),
      canceled: Boolean(expense?.canceledAt),
    };
  }

  async findDetail(id: number): Promise<ExpenseInvoiceDetail | null> {
    const stored = this.invoices.find((s) => s.id === id);
    const expense = this.records.find((r) => r.id === stored?.expenseId);
    if (!stored || !expense) return null;
    const { accessKey, issuerName, issuedAt, items, ...rest } = stored.invoice;
    return {
      ...rest,
      id,
      accessKey,
      vendorName: this.vendorName(stored.invoice),
      legalName: issuerName,
      issuedAt: issuedAt.toISOString(),
      businessDiscount: stored.businessDiscount,
      items: items.map((item) => ({
        ...item,
        outsideBusiness: stored.outside.has(item.position),
      })),
      expenseId: expense.id,
      expenseAmount: expense.amount,
      closingId: expense.closingId,
    };
  }

  async findVendorNickname(cnpjRoot: string): Promise<string | null> {
    return this.nicknames.get(cnpjRoot) ?? null;
  }

  async findLastSuggestion(
    cnpjRoot: string,
  ): Promise<InvoiceSuggestion | null> {
    const last = this.invoices
      .filter((s) => cnpjRootOf(s.invoice.issuerCnpj) === cnpjRoot)
      .at(-1);
    const expense = this.records.find((r) => r.id === last?.expenseId);
    if (!expense) return null;
    return {
      expenseTypeId: expense.expenseTypeId,
      description: expense.description,
    };
  }

  /** Como o Prisma: da nota mais nova (emissão) para a mais antiga; as linhas na ordem da nota. */
  async findOutsideDecisions(
    cnpjRoot: string,
    codes: string[],
  ): Promise<OutsideDecision[]> {
    return this.invoices
      .filter((s) => cnpjRootOf(s.invoice.issuerCnpj) === cnpjRoot)
      .sort(
        (a, b) => b.invoice.issuedAt.getTime() - a.invoice.issuedAt.getTime(),
      )
      .flatMap((s) =>
        s.invoice.items
          .filter((item) => codes.includes(item.code))
          .map((item) => ({
            code: item.code,
            outsideBusiness: s.outside.has(item.position),
          })),
      );
  }

  private storeInvoice(
    expenseId: number,
    { invoice, outsidePositions, businessDiscount }: AttachedInvoice,
  ): void {
    const itemIds = new Map<number, number>();
    for (const item of invoice.items) {
      itemIds.set(item.position, this.nextInvoiceItemId++);
    }
    this.invoices.push({
      id: this.nextInvoiceId++,
      expenseId,
      invoice,
      outside: new Set(outsidePositions),
      businessDiscount,
      stockEnteredAt: null,
      itemIds,
    });
  }

  private dropInvoice(expenseId: number): void {
    const index = this.invoices.findIndex((s) => s.expenseId === expenseId);
    if (index >= 0) this.invoices.splice(index, 1);
  }

  private vendorName(invoice: NfceInvoice): string {
    const nickname = this.nicknames.get(cnpjRootOf(invoice.issuerCnpj));
    return vendorDisplayName({
      nickname: nickname ?? null,
      legalName: invoice.issuerName,
    });
  }

  private withInvoice(id: number): ExpenseRecord {
    const record = this.records.find((r) => r.id === id);
    if (!record) throw new Error(`FakeExpenseRepository sem o gasto ${id}`);
    const stored = this.invoices.find((s) => s.expenseId === id);
    const invoice = stored && {
      id: stored.id,
      vendorName: this.vendorName(stored.invoice),
      issuedAt: stored.invoice.issuedAt.toISOString(),
      itemCount: stored.invoice.items.length,
      outsideItemCount: stored.outside.size,
      outsideTotal: outsideTotalOf(stored),
      amountDue: stored.invoice.amountDue,
      stockEnteredAt: stored.stockEnteredAt?.toISOString() ?? null,
    };
    const items = this.items
      .filter((i) => i.expenseId === id)
      .sort((a, b) => a.position - b.position)
      .map(({ expenseId: _eid, ...item }) => item);
    return {
      ...record,
      invoice: invoice ?? null,
      items,
      priceReview: priceReviewOf(
        items.map((i) => i.amount),
        toCents(record.amount),
      ),
      invoiceDiscount: stored?.invoice.discount,
      invoiceItems: stored?.invoice.items.map((item) => ({
        position: item.position,
        total: item.total,
        outsideBusiness: stored.outside.has(item.position),
      })),
    };
  }
}

export class FakeExpenseTypeRepository implements ExpenseTypeRepository {
  readonly records: ExpenseTypeRecord[] = [
    { id: 1, name: 'Gás', nameKey: 'gas', active: true },
    { id: 2, name: 'Velho', nameKey: 'velho', active: false },
    { id: 3, name: 'Mercado', nameKey: 'mercado', active: true },
  ];

  async list(): Promise<ExpenseTypeRecord[]> {
    return this.records;
  }

  async findById(id: number): Promise<ExpenseTypeRecord | null> {
    return this.records.find((r) => r.id === id) ?? null;
  }

  async create(data: ExpenseTypeData): Promise<ExpenseTypeRecord> {
    throw new Error(`não usado neste teste: ${data.name}`);
  }

  async update(id: number): Promise<ExpenseTypeRecord> {
    throw new Error(`não usado neste teste: ${id}`);
  }
}

/** Soma das linhas de fora da nota guardada, como o Prisma (centavos, sem float). */
function outsideTotalOf(stored: StoredInvoice): string {
  const cents = stored.invoice.items
    .filter((item) => stored.outside.has(item.position))
    .reduce((sum, item) => sum + toCents(item.total), 0);
  if (cents === 0) return '0.00';
  const discountCents = toCents(stored.invoice.discount);
  const businessDiscountCents = toCents(stored.businessDiscount);
  const netCents = cents - (discountCents - businessDiscountCents);
  return formatCents(netCents);
}

/** Noite do fechamento: o de hoje (id 10) é 22/09; qualquer outro, um dia antigo. */
function closingDate(closingId: number): string {
  return closingId === TODAY_CLOSING_ID ? '2026-09-22' : '2026-08-01';
}

export class FakeClosingLookup implements ClosingLookup {
  today: ClosingRecord = {
    id: TODAY_CLOSING_ID,
    businessDate: closingDate(TODAY_CLOSING_ID),
    status: 'OPEN',
    motoboyDailyRate: '40.00',
    closedById: null,
    closedAt: null,
    reopenedById: null,
    reopenedAt: null,
    notes: null,
    openingCash: null,
    openedById: null,
    openedAt: null,
    countedById: null,
    countedAt: null,
  };

  askedDates: (string | undefined)[] = [];

  async getFor(_user: SessionUser, rawDate?: string): Promise<ClosingRecord> {
    this.askedDates.push(rawDate);
    return this.today;
  }

  async getOrCreateFor(
    _user: SessionUser,
    rawDate?: string,
  ): Promise<ClosingRecord> {
    this.askedDates.push(rawDate);
    return this.today;
  }

  /** Id diferente do de hoje = fechamento antigo, fora da noite em andamento do caixa. */
  async getById(id: number): Promise<ClosingRecord> {
    if (id === this.today.id) return this.today;
    return { ...this.today, id, businessDate: closingDate(id) };
  }

  assertEditable(user: SessionUser, closing: ClosingRecord): void {
    assertCanEditClosing(user, closing, [this.today.businessDate]);
  }

  assertViewable(user: SessionUser, closing: ClosingRecord): void {
    assertCanSelectDate(user, closing.businessDate, [this.today.businessDate]);
  }

  async getByDate(): Promise<ClosingRecord> {
    return this.today;
  }
}

/** Leitor de nota do gasto com a SEFAZ de mentira e o repositório fake. */
export function buildInvoiceReader(
  repo: FakeExpenseRepository,
  pages: FakeNfcePageSource,
): ExpenseInvoiceReader {
  return new ExpenseInvoiceReader(new NfceReaderService(pages), repo);
}
