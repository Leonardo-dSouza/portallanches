import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import type { SessionUser } from '../auth/session-user.js';
import { CLOSING_LOOKUP, type ClosingLookup } from '../closing/closing.api.js';
import { CLOCK, type Clock } from '../common/clock.js';
import { toCents } from '../common/money.js';
import type { PurchaseDocument } from '../nfce/nfce-invoice.js';
import {
  buildStockCandidates,
  type InvoiceStockCandidate,
  type PlannedInvoiceStockLot,
} from '../purchases/invoice-stock-entry.js';
import type { ExpenseEventRecord } from './expense-events.js';
import {
  parseExpenseInput,
  splitExpenseInput,
  type ExpenseInvoiceFields,
  type InvoiceSource,
  type ReadInvoice,
  type SplitExpenseInput,
} from './expense-input.js';
import { ExpenseInvoiceReader } from './expense-invoice-reader.js';
import {
  findStockLinksOf,
  planNewInvoiceStock,
  planUpdatedInvoiceStock,
} from './expense-invoice-stock.js';
import type { ExpenseItemInput } from './expense-items-input.js';
import {
  EXPENSE_REPOSITORY,
  type AfterExpenseSaved,
  type AttachedInvoice,
  type ExpenseInvoiceChange,
  type ExpenseItemRecord,
  type ExpenseRecord,
  type ExpenseRepository,
  type ExpenseSupply,
  type ResolvedExpenseItem,
} from './expense-repository.js';
import {
  assertEnteredItemsUnchanged,
  assertEnteredInvoiceKept,
  assertNoItemsWithInvoice,
  convertExpenseItems,
  createdEvent,
  editedEvent,
  isAlreadyEntered,
  keptInvoice,
  newInvoiceSource,
  sourceOf,
} from './expense-service-helpers.js';
import { ExpenseTypeService } from './expense-type.service.js';
import { fillItemAmounts } from './item-prices.js';
import { assertNoInvoiceDiscounts } from './item-discounts-input.js';
import {
  assertNoInvoiceMarks,
  checkedBusinessDiscount,
  outsidePositionsOf,
  withItemDiscounts,
  type ItemDiscount,
} from './outside-items.js';

@Injectable()
export class ExpenseService {
  constructor(
    @Inject(EXPENSE_REPOSITORY) private readonly expenses: ExpenseRepository,
    @Inject(CLOSING_LOOKUP) private readonly closings: ClosingLookup,
    @Inject(ExpenseTypeService) private readonly types: ExpenseTypeService,
    @Inject(ExpenseInvoiceReader)
    private readonly invoiceReader: ExpenseInvoiceReader,
    @Optional()
    @Inject(CLOCK)
    private readonly clock: Clock = () => new Date(),
  ) {}

  /**
   * Lança um gasto/compra no fechamento da data escolhida (padrão: hoje). Com `invoiceCode`,
   * lê a nota (na SEFAZ ou em `invoicePage`, o HTML salvo) e prende ao gasto; sem nota, pode
   * levar `items` digitados que geram lotes no estoque e preços em Compras. `afterSaved` entra na
   * transação do gasto (o bot encerra o rascunho nela, 2026-12-28).
   *
   * @example await service.create(user, { expenseTypeId: 1, amount: 120 });
   */
  async create(
    user: SessionUser,
    body: unknown,
    rawDate?: string,
    afterSaved?: AfterExpenseSaved,
  ): Promise<ExpenseRecord> {
    const input = splitExpenseInput(parseExpenseInput(body));
    const source = newInvoiceSource(input.invoice);
    return this.record(user, input, source, rawDate, afterSaved);
  }

  /**
   * Lança o gasto de uma nota já lida (bot do WhatsApp, 2026-12-23), sem consultar a SEFAZ de novo:
   * ela é instável, e a nota já foi conferida. As conferências do gasto são as mesmas do `create`.
   *
   * @example await service.createFromInvoice(user, { invoice, links: [] }, { expenseTypeId: 1, amount: 120 }, '2026-12-23');
   */
  async createFromInvoice(
    user: SessionUser,
    read: ReadInvoice,
    body: unknown,
    rawDate: string,
    afterSaved?: AfterExpenseSaved,
  ): Promise<ExpenseRecord> {
    const input = splitExpenseInput(parseExpenseInput(body));
    const source = { kind: 'read' as const, ...read };
    return this.record(user, input, source, rawDate, afterSaved);
  }

  /** O que vem depois de conferir o corpo, igual para a nota do Caixa e a já lida. */
  private async record(
    user: SessionUser,
    input: SplitExpenseInput,
    source: InvoiceSource | null,
    rawDate?: string,
    afterSaved?: AfterExpenseSaved,
  ): Promise<ExpenseRecord> {
    const closing = await this.closings.getOrCreateFor(user, rawDate);
    this.closings.assertEditable(user, closing);
    await this.types.requireActive(input.data.expenseTypeId);
    const { invoice, items, lots } = await this.newParts(user, input, source);
    return this.expenses.create(
      closing.id,
      user.id,
      input.data,
      invoice,
      createdEvent(user, input.data, invoice, items),
      items,
      lots,
      afterSaved,
    );
  }

  async replace(
    user: SessionUser,
    id: number,
    body: unknown,
  ): Promise<ExpenseRecord> {
    const input = splitExpenseInput(parseExpenseInput(body));
    const existing = await this.findActive(user, id);
    await this.types.requireActive(input.data.expenseTypeId);
    const { change, items, lots } = await this.replacedParts(
      user,
      input,
      existing,
    );
    return this.expenses.update(
      existing.id,
      input.data,
      change,
      editedEvent(user, existing, input.data, change, items),
      items,
      user.id,
      lots,
    );
  }

  /**
   * Cancela o gasto no lugar de apagar (decisão de 2026-11-08). Fica na lista riscado,
   * sai de todas as somas e estorna o saldo restante dos lotes ligados a ele.
   *
   * @example await service.cancel(user, 12);
   */
  async cancel(user: SessionUser, id: number): Promise<ExpenseRecord> {
    const existing = await this.findActive(user, id);
    return this.expenses.cancel(existing.id, user.id, this.clock(), {
      userId: user.id,
      details: { kind: 'CANCELED' },
    });
  }

  /**
   * Restaura um gasto cancelado. Exclusivo para o admin (rota com @Roles('ADMIN')).
   *
   * @example await service.restore(adminUser, 12);
   */
  async restore(user: SessionUser, id: number): Promise<ExpenseRecord> {
    const existing = await this.findEditable(user, id);
    if (!existing.canceledAt)
      throw new ConflictException(
        `Gasto #${existing.id} não está cancelado: esperado um gasto cancelado`,
      );
    return this.expenses.restore(existing.id, {
      userId: user.id,
      details: { kind: 'RESTORED' },
    });
  }

  /**
   * O histórico de eventos do gasto. Exclusivo para o admin.
   *
   * @example await service.listEvents(12);
   */
  async listEvents(id: number): Promise<ExpenseEventRecord[]> {
    const existing = await this.expenses.findById(id);
    if (!existing) throw new NotFoundException(`Gasto ${id} não encontrado`);
    return this.expenses.listEvents(id);
  }

  /**
   * Itens da nota de um gasto salvo que ainda podem entrar no estoque, para lançar a nota
   * depois (o gasto foi salvo sem estoque). Nota já lançada ou gasto sem nota: lista vazia.
   *
   * @example await service.invoiceStockCandidates(user, 12) // [{ position: 2, supplyName: 'Pão', … }]
   */
  async invoiceStockCandidates(
    user: SessionUser,
    id: number,
  ): Promise<InvoiceStockCandidate[]> {
    const existing = await this.findEditable(user, id);
    if (!existing.invoice) return [];
    const target = await this.expenses.findInvoiceStockData(existing.id);
    if (!target || target.stockEnteredAt !== null) return [];
    const links = await findStockLinksOf(
      this.expenses,
      target.cnpjRoot,
      target.items,
    );
    return buildStockCandidates(
      target.items,
      outsidePositionsOf(target.items),
      links,
    );
  }

  async listFor(user: SessionUser, rawDate?: string): Promise<ExpenseRecord[]> {
    const closing = await this.closings.getFor(user, rawDate);
    return this.expenses.listByClosing(closing.id);
  }

  async listByDate(rawDate: string): Promise<ExpenseRecord[]> {
    const closing = await this.closings.getByDate(rawDate);
    return this.expenses.listByClosing(closing.id);
  }

  private async resolveItems(
    user: SessionUser,
    inputs: ExpenseItemInput[],
    expenseAmount: string,
    previous: readonly ExpenseItemRecord[] = [],
  ): Promise<ResolvedExpenseItem[]> {
    if (inputs.length === 0) return [];
    const entered = inputs.map((item, idx) =>
      isAlreadyEntered(item, idx + 1, previous),
    );
    const supplies = await this.loadActiveSupplies(
      inputs.map((i) => i.supplyId),
      inputs.filter((_, idx) => !entered[idx]).map((i) => i.supplyId),
    );
    const converted = convertExpenseItems(
      inputs,
      { supplies, entered, previous },
      user,
    );
    return this.withFilledAmounts(converted, expenseAmount, supplies);
  }

  /** Linhas sem valor recebem a parte do gasto pelo último preço de cada insumo. */
  private async withFilledAmounts(
    converted: ResolvedExpenseItem[],
    expenseAmount: string,
    supplies: Map<number, ExpenseSupply>,
  ): Promise<ResolvedExpenseItem[]> {
    const lastPrices = await this.loadLastUnitPrices(supplies);
    const amounts = fillItemAmounts(
      converted.map((c) => ({
        supplyId: c.supplyId,
        quantity: c.quantity,
        amount: c.amount,
      })),
      toCents(expenseAmount),
      lastPrices,
    );
    return converted.map((item, idx) => ({ ...item, amount: amounts[idx] }));
  }

  /** `items` ausente = manter os itens (como a nota); só a lista enviada troca os itens. */
  private async replacedItems(
    user: SessionUser,
    input: SplitExpenseInput,
    existing: ExpenseRecord,
  ): Promise<ResolvedExpenseItem[]> {
    if (input.items === undefined) return existing.items;
    return this.resolveItems(
      user,
      input.items,
      input.data.amount,
      existing.items,
    );
  }

  /** `mustBeActive`: os insumos das linhas novas ou trocadas (as que já entraram no estoque passam). */
  private async loadActiveSupplies(
    ids: number[],
    mustBeActive: number[] = ids,
  ): Promise<Map<number, ExpenseSupply>> {
    const found = await this.expenses.findExpenseSupplies([...new Set(ids)]);
    const byId = new Map(found.map((s) => [s.id, s]));
    const missing = ids.find((id) => !byId.has(id));
    if (missing !== undefined)
      throw new NotFoundException(`Insumo ${missing} não encontrado`);
    const required = new Set(mustBeActive);
    const inactive = found.find((s) => !s.active && required.has(s.id));
    if (inactive)
      throw new BadRequestException(
        `Insumo "${inactive.name}" (${inactive.id}) está inativo: reative em Cadastros → Insumos`,
      );
    return byId;
  }

  private async loadLastUnitPrices(
    supplies: Map<number, ExpenseSupply>,
  ): Promise<Map<number, string>> {
    const fromItems = await this.expenses.findLastSupplyUnitPrices([
      ...supplies.keys(),
    ]);
    const prices = new Map<number, string>();
    for (const [id, supply] of supplies) {
      const price = fromItems.get(id) ?? supply.unitCost;
      if (price !== null) prices.set(id, price);
    }
    return prices;
  }

  /** Nota ausente no corpo = manter; null = tirar; texto = ler de novo e prender. */
  private async invoiceChange(
    input: ExpenseInvoiceFields,
    existing: ExpenseRecord,
  ): Promise<ExpenseInvoiceChange> {
    const { invoiceCode, invoicePage, outsidePositions, itemDiscounts } = input;
    if (invoiceCode === undefined)
      return keptInvoice(existing, outsidePositions, itemDiscounts);
    if (invoiceCode === null) {
      assertNoInvoiceMarks(outsidePositions);
      assertNoInvoiceDiscounts(itemDiscounts);
      return { kind: 'remove' };
    }
    const attached = await this.attach(
      sourceOf(invoiceCode, invoicePage),
      existing.id,
      outsidePositions,
      itemDiscounts,
    );
    return { kind: 'attach', ...attached };
  }

  /** Lê a nota e confere marcas e descontos contra os itens dela (sem lista = nenhum). */
  private async attach(
    source: InvoiceSource,
    ownExpenseId: number | null,
    outsidePositions: number[] = [],
    itemDiscounts: ItemDiscount[] = [],
  ): Promise<AttachedInvoice> {
    const invoice = await this.invoiceReader.readUnused(source, ownExpenseId);
    const businessDiscount = checkedBusinessDiscount(
      withItemDiscounts(invoice.items, itemDiscounts),
      outsidePositions,
      invoice.discount,
    );
    return { invoice, outsidePositions, businessDiscount, itemDiscounts };
  }

  /** Nota, lotes da nota e itens de um gasto novo, conferidos nesta ordem. */
  private async newParts(
    user: SessionUser,
    input: SplitExpenseInput,
    source: InvoiceSource | null,
  ): Promise<{
    invoice: AttachedInvoice | null;
    items: ResolvedExpenseItem[];
    lots: PlannedInvoiceStockLot[];
  }> {
    const invoice = await this.newInvoice(input.invoice, source);
    const lots = await planNewInvoiceStock(
      this.expenses,
      invoice,
      input.invoiceStock,
      source?.kind === 'read' ? source.links : [],
    );
    const items = await this.resolveItems(
      user,
      input.items ?? [],
      input.data.amount,
    );
    return { invoice, items, lots };
  }

  /** Troca da nota, lotes da nota e itens de um gasto editado, com as travas do que já entrou no estoque. */
  private async replacedParts(
    user: SessionUser,
    input: SplitExpenseInput,
    existing: ExpenseRecord,
  ): Promise<{
    change: ExpenseInvoiceChange;
    items: ResolvedExpenseItem[];
    lots: PlannedInvoiceStockLot[];
  }> {
    const change = await this.invoiceChange(input.invoice, existing);
    assertEnteredInvoiceKept(existing, change);
    assertNoItemsWithInvoice(input.items ?? existing.items, existing, change);
    const lots = await planUpdatedInvoiceStock(this.expenses, existing, {
      change,
      outsidePositions: input.invoice.outsidePositions,
      choices: input.invoiceStock,
    });
    const items = await this.replacedItems(user, input, existing);
    assertEnteredItemsUnchanged(existing.items, items);
    return { change, items, lots };
  }

  /** Nota de um gasto novo: com origem, lê e prende; sem ela, nada de marcas nem desconto. */
  private async newInvoice(
    fields: ExpenseInvoiceFields,
    source: InvoiceSource | null,
  ): Promise<AttachedInvoice | null> {
    if (!source) {
      assertNoInvoiceMarks(fields.outsidePositions);
      assertNoInvoiceDiscounts(fields.itemDiscounts);
      return null;
    }
    return this.attach(
      source,
      null,
      fields.outsidePositions,
      fields.itemDiscounts,
    );
  }

  /** Gasto editável e ainda ativo: 409 se já foi cancelado. */
  private async findActive(
    user: SessionUser,
    id: number,
  ): Promise<ExpenseRecord> {
    const existing = await this.findEditable(user, id);
    if (existing.canceledAt)
      throw new ConflictException(
        `Gasto #${existing.id} já cancelado: esperado gasto ativo`,
      );
    return existing;
  }

  private async findEditable(
    user: SessionUser,
    id: number,
  ): Promise<ExpenseRecord> {
    const existing = await this.expenses.findById(id);
    if (!existing) throw new NotFoundException(`Gasto ${id} não encontrado`);
    const closing = await this.closings.getById(existing.closingId);
    this.closings.assertEditable(user, closing);
    return existing;
  }
}
