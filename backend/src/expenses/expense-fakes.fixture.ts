import { toCents } from '../common/money.js';
import type { Prisma } from '../generated/prisma/client.js';
import { FakeNfcePageSource } from '../nfce/nfce-fakes.fixture.js';
import type { PurchaseDocument } from '../nfce/nfce-invoice.js';
import { NfceReaderService } from '../nfce/nfce-reader.service.js';
import { paidUnitPriceOf } from '../purchases/paid-price.js';
import { unitCostFromPaid } from '../stock/entry-cost.js';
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
  AfterExpenseSaved,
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
import {
  FakeExpenseStock,
  type FakeExpenseLot,
} from './expense-stock-fakes.fixture.js';
import {
  ADMIN,
  closingDate,
  discountMap,
  FAKE_EXPENSE_SUPPLIES,
  outsideTotalOf,
  type StoredInvoice,
} from './expense-support-fakes.fixture.js';
import { priceReviewOf } from './item-prices.js';
import type { OutsideDecision } from './outside-items.js';
import { cnpjRootOf, vendorDisplayName } from './vendor-display.js';

// Usuários, fechamento e tipos de gasto falsos em expense-support-fakes.fixture.ts; reexportados.
export {
  ADMIN,
  CAIXA,
  FakeClosingLookup,
  FakeExpenseTypeRepository,
  TODAY_CLOSING_ID,
} from './expense-support-fakes.fixture.js';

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
  /** Lotes, movimentos e oversale; `lots`/`movements`/`oversales` ficam à mão dos testes. */
  readonly stock = new FakeExpenseStock();
  readonly lots = this.stock.lots;
  readonly movements = this.stock.movements;
  readonly oversales = this.stock.oversales;
  readonly stockLinks: (InvoiceSupplyLink & { cnpjRoot: string })[] = [];
  /** Cópia por teste: um teste que desativa um insumo não vaza para o próximo. */
  readonly supplies: ExpenseSupply[] = FAKE_EXPENSE_SUPPLIES.map((s) => ({
    ...s,
  }));
  readonly nicknames = new Map<string, string>();
  readonly events = new Map<number, ExpenseEventRecord[]>();
  private nextInvoiceId = 101;
  private nextInvoiceItemId = 1;
  private nextItemId = 1;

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
        unit: i.unit,
        unitPrice: i.unitPrice,
        paidUnitPrice: paidUnitPriceOf(
          i.unitPrice,
          i.quantity,
          stored.discounts.get(i.position) ?? '0.00',
        ),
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
    afterSaved?: AfterExpenseSaved,
  ): Promise<ExpenseRecord> {
    const id = this.records.length + 1;
    // A transação de verdade desfaz tudo quando este passo falha; aqui ele roda antes de guardar.
    await afterSaved?.({} as Prisma.TransactionClient, id);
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
    this.stock.reverse(this.ownsLot(id), canceledById, at);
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
    const { canceledAt } = this.records[index];
    if (canceledAt) this.stock.restore(canceledAt, event.userId);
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
    const unitCost =
      item.amount !== null
        ? unitCostFromPaid(item.amount, item.quantity)
        : null;
    this.stock.enterLot(
      {
        supplyId: item.supplyId,
        expenseItemId: itemId,
        invoiceItemId: null,
        quantity: item.quantity,
        expiresOn: item.expiresOn,
        unitCost,
      },
      userId,
    );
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
      if (existing) this.repriceEntered(existing, item);
      else this.storeItem(expenseId, item, userId);
    }
  }

  /** Igual ao repositório: item que já entrou no estoque só troca o valor, e o lote acompanha. */
  private repriceEntered(
    existing: { id: number; amount: string | null },
    item: ResolvedExpenseItem,
  ): void {
    existing.amount = item.amount;
    const lot = this.lots.find((l) => l.expenseItemId === existing.id);
    if (!lot) return;
    lot.unitCost =
      item.amount !== null
        ? unitCostFromPaid(item.amount, item.quantity)
        : null;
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
      this.stock.enterLot(
        {
          supplyId: planned.supplyId,
          expenseItemId: null,
          invoiceItemId: stored.itemIds.get(planned.position) ?? null,
          quantity: planned.quantity,
          expiresOn: planned.expiresOn,
          unitCost: planned.unitCost,
        },
        userId,
      );
    }
  }

  /** Os lotes nascidos do gasto: dos itens digitados ou dos itens da nota dele. */
  private ownsLot(expenseId: number): (lot: FakeExpenseLot) => boolean {
    const itemIds = new Set(
      this.items.filter((i) => i.expenseId === expenseId).map((i) => i.id),
    );
    const stored = this.invoices.find((s) => s.expenseId === expenseId);
    const invoiceItemIds = new Set(stored?.itemIds.values() ?? []);
    return (lot) =>
      (lot.expenseItemId !== null && itemIds.has(lot.expenseItemId)) ||
      (lot.invoiceItemId !== null && invoiceItemIds.has(lot.invoiceItemId));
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
      if (change.itemDiscounts) {
        kept.discounts = discountMap(change.itemDiscounts);
        this.stock.refreshInvoiceLotCosts(kept);
      }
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
      items: items.map((item) => {
        const discount = stored.discounts.get(item.position) ?? '0.00';
        return {
          ...item,
          outsideBusiness: stored.outside.has(item.position),
          discount,
          paidUnitPrice: paidUnitPriceOf(
            item.unitPrice,
            item.quantity,
            discount,
          ),
        };
      }),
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
    {
      invoice,
      outsidePositions,
      businessDiscount,
      itemDiscounts,
    }: AttachedInvoice,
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
      discounts: discountMap(itemDiscounts),
      stockEnteredAt: null,
      itemIds,
    });
  }

  private dropInvoice(expenseId: number): void {
    const index = this.invoices.findIndex((s) => s.expenseId === expenseId);
    if (index >= 0) this.invoices.splice(index, 1);
  }

  private vendorName(invoice: PurchaseDocument): string {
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
        discount: stored.discounts.get(item.position) ?? '0.00',
        outsideBusiness: stored.outside.has(item.position),
      })),
    };
  }
}

/** Leitor de nota do gasto com a SEFAZ de mentira e o repositório fake. */
export function buildInvoiceReader(
  repo: FakeExpenseRepository,
  pages: FakeNfcePageSource,
): ExpenseInvoiceReader {
  return new ExpenseInvoiceReader(new NfceReaderService(pages), repo);
}
