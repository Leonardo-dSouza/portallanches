import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import type { SessionUser } from '../auth/session-user.js';
import {
  CLOSING_LOOKUP,
  type ClosingLookup,
} from '../closing/closing-lookup.js';
import { CLOCK, type Clock } from '../common/clock.js';
import { toCents } from '../common/money.js';
import {
  buildStockCandidates,
  type InvoiceStockCandidate,
  planExpenseInvoiceStock,
  type InvoiceStockChoice,
  type PlannedInvoiceStockLot,
  type StockInvoiceItem,
} from '../purchases/invoice-stock-entry.js';
import {
  snapshotOfExpense,
  type ExpenseEventRecord,
} from './expense-events.js';
import {
  parseExpenseInput,
  type ExpenseInput,
  type InvoiceSource,
} from './expense-input.js';
import { ExpenseInvoiceReader } from './expense-invoice-reader.js';
import type { ExpenseItemInput } from './expense-items-input.js';
import {
  EXPENSE_REPOSITORY,
  type AttachedInvoice,
  type ExpenseInvoiceChange,
  type ExpenseItemRecord,
  type ExpenseRecord,
  type ExpenseRepository,
  type ExpenseSupply,
  type InvoiceStockTargetData,
  type ResolvedExpenseItem,
} from './expense-repository.js';
import {
  afterSnapshot,
  assertEnteredItemsUnchanged,
  assertEnteredInvoiceKept,
  assertNoItemsWithInvoice,
  convertExpenseItem,
  createdSnapshot,
  isAlreadyEntered,
  keepPreviousAmounts,
  keptInvoice,
  sourceOf,
} from './expense-service-helpers.js';
import { ExpenseTypeService } from './expense-type.service.js';
import { fillItemAmounts } from './item-prices.js';
import {
  assertNoInvoiceDiscount,
  assertNoInvoiceMarks,
  assertOutsidePositions,
  outsideGrossCentsOf,
  resolveBusinessDiscount,
} from './outside-items.js';
import { cnpjRootOf } from './vendor-display.js';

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
   * levar `items` digitados que geram lotes no estoque e preços em Compras.
   *
   * @example await service.create(user, { expenseTypeId: 1, amount: 120 });
   */
  async create(
    user: SessionUser,
    body: unknown,
    rawDate?: string,
  ): Promise<ExpenseRecord> {
    const {
      invoiceCode,
      invoicePage,
      outsidePositions,
      businessDiscount,
      items,
      invoiceStock,
      ...data
    } = parseExpenseInput(body);
    const closing = await this.closings.getOrCreateFor(user, rawDate);
    this.closings.assertEditable(user, closing);
    await this.types.requireActive(data.expenseTypeId);
    if (!invoiceCode) {
      assertNoInvoiceMarks(outsidePositions);
      assertNoInvoiceDiscount(businessDiscount);
    }
    const invoice = invoiceCode
      ? await this.attach(
          sourceOf(invoiceCode, invoicePage),
          null,
          outsidePositions,
          businessDiscount,
        )
      : null;
    const invoiceStockLots = await this.planNewInvoiceStock(
      invoice,
      invoiceStock ?? [],
    );
    const resolvedItems = await this.resolveItems(
      user,
      items ?? [],
      data.amount,
    );
    return this.expenses.create(
      closing.id,
      user.id,
      data,
      invoice,
      {
        userId: user.id,
        details: {
          kind: 'CREATED',
          expense: createdSnapshot(data, invoice, resolvedItems),
        },
      },
      resolvedItems,
      invoiceStockLots,
    );
  }

  async replace(
    user: SessionUser,
    id: number,
    body: unknown,
  ): Promise<ExpenseRecord> {
    const {
      invoiceCode,
      invoicePage,
      outsidePositions,
      businessDiscount,
      items,
      invoiceStock,
      ...data
    } = parseExpenseInput(body);
    const existing = await this.findEditable(user, id);
    if (existing.canceledAt)
      throw new ConflictException(
        `Gasto #${existing.id} já cancelado: esperado gasto ativo`,
      );
    await this.types.requireActive(data.expenseTypeId);
    const change = await this.invoiceChange(
      { invoiceCode, invoicePage, outsidePositions, businessDiscount },
      existing,
    );
    assertEnteredInvoiceKept(existing, change);
    // `items` ausente = manter os itens (como a nota); só a lista enviada troca os itens.
    const nextItems = items ?? [];
    assertNoItemsWithInvoice(items ?? existing.items, existing, change);
    const invoiceStockLots = await this.planUpdatedInvoiceStock(
      existing,
      change,
      outsidePositions,
      invoiceStock ?? [],
    );
    const resolvedItems =
      items === undefined
        ? existing.items
        : await this.resolveItems(user, nextItems, data.amount, existing.items);
    assertEnteredItemsUnchanged(existing.items, resolvedItems);
    return this.expenses.update(
      existing.id,
      data,
      change,
      {
        userId: user.id,
        details: {
          kind: 'EDITED',
          before: snapshotOfExpense(existing),
          after: afterSnapshot(data, existing, change, resolvedItems),
        },
      },
      resolvedItems,
      user.id,
      invoiceStockLots,
    );
  }

  /**
   * Cancela o gasto no lugar de apagar (decisão de 2026-11-08). Fica na lista riscado,
   * sai de todas as somas e estorna o saldo restante dos lotes ligados a ele.
   *
   * @example await service.cancel(user, 12);
   */
  async cancel(user: SessionUser, id: number): Promise<ExpenseRecord> {
    const existing = await this.findEditable(user, id);
    if (existing.canceledAt)
      throw new ConflictException(
        `Gasto #${existing.id} já cancelado: esperado gasto ativo`,
      );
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
    const codes = [...new Set(target.items.map((i) => i.code))];
    const links = await this.expenses.findInvoiceStockLinks(
      target.cnpjRoot,
      codes,
    );
    const outside = target.items
      .filter((i) => i.outsideBusiness)
      .map((i) => i.position);
    return buildStockCandidates(target.items, outside, links);
  }

  async listFor(user: SessionUser, rawDate?: string): Promise<ExpenseRecord[]> {
    const closing = await this.closings.getFor(user, rawDate);
    return this.expenses.listByClosing(closing.id);
  }

  async listByDate(rawDate: string): Promise<ExpenseRecord[]> {
    const closing = await this.closings.getByDate(rawDate);
    return this.expenses.listByClosing(closing.id);
  }

  private async planNewInvoiceStock(
    invoice: AttachedInvoice | null,
    choices: InvoiceStockChoice[],
  ): Promise<PlannedInvoiceStockLot[]> {
    if (choices.length === 0) return [];
    if (!invoice) {
      throw new BadRequestException(
        'Campo "invoiceStock" inválido: esperado gasto com nota fiscal',
      );
    }
    return this.planInvoiceLots(
      cnpjRootOf(invoice.invoice.issuerCnpj),
      invoice.invoice.items,
      invoice.outsidePositions,
      choices,
    );
  }

  private async planUpdatedInvoiceStock(
    existing: ExpenseRecord,
    change: ExpenseInvoiceChange,
    outsidePositions: number[] | undefined,
    choices: InvoiceStockChoice[],
  ): Promise<PlannedInvoiceStockLot[]> {
    if (choices.length === 0) return [];
    if (change.kind === 'attach')
      return this.planNewInvoiceStock(change, choices);
    const target = await this.keptInvoiceStockTarget(existing, change);
    const effectiveOutside =
      outsidePositions ??
      target.items.filter((i) => i.outsideBusiness).map((i) => i.position);
    return this.planInvoiceLots(
      target.cnpjRoot,
      target.items,
      effectiveOutside,
      choices,
    );
  }

  /** A nota mantida no gasto, ainda fora do estoque: 400 sem nota, 409 se já entrou. */
  private async keptInvoiceStockTarget(
    existing: ExpenseRecord,
    change: ExpenseInvoiceChange,
  ): Promise<InvoiceStockTargetData> {
    const target =
      change.kind === 'remove' || !existing.invoice
        ? null
        : await this.expenses.findInvoiceStockData(existing.id);
    if (!target) {
      throw new BadRequestException(
        'Campo "invoiceStock" inválido: esperado gasto com nota fiscal',
      );
    }
    if (target.stockEnteredAt !== null) {
      throw new ConflictException(
        `Nota fiscal ${target.invoiceId} já foi lançada no estoque`,
      );
    }
    return target;
  }

  private async planInvoiceLots(
    cnpjRoot: string,
    items: readonly StockInvoiceItem[],
    outsidePositions: readonly number[],
    choices: readonly InvoiceStockChoice[],
  ): Promise<PlannedInvoiceStockLot[]> {
    const codes = [...new Set(items.map((i) => i.code))];
    const links = await this.expenses.findInvoiceStockLinks(cnpjRoot, codes);
    return planExpenseInvoiceStock(items, outsidePositions, links, choices);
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
    const converted = keepPreviousAmounts(
      inputs.map((item, idx) =>
        convertExpenseItem(
          item,
          supplies.get(item.supplyId)!,
          idx + 1,
          user,
          entered[idx],
        ),
      ),
      previous,
      user,
    );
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
    input: Pick<
      ExpenseInput,
      'invoiceCode' | 'invoicePage' | 'outsidePositions' | 'businessDiscount'
    >,
    existing: ExpenseRecord,
  ): Promise<ExpenseInvoiceChange> {
    const { invoiceCode, invoicePage, outsidePositions, businessDiscount } =
      input;
    if (invoiceCode === undefined)
      return keptInvoice(existing, outsidePositions, businessDiscount);
    if (invoiceCode === null) {
      assertNoInvoiceMarks(outsidePositions);
      assertNoInvoiceDiscount(businessDiscount);
      return { kind: 'remove' };
    }
    const attached = await this.attach(
      sourceOf(invoiceCode, invoicePage),
      existing.id,
      outsidePositions,
      businessDiscount,
    );
    return { kind: 'attach', ...attached };
  }

  /** Lê a nota e confere as marcas contra os itens dela (sem lista = a nota inteira). */
  private async attach(
    source: InvoiceSource,
    ownExpenseId: number | null,
    outsidePositions: number[] = [],
    businessDiscount?: string,
  ): Promise<AttachedInvoice> {
    const invoice = await this.invoiceReader.readUnused(source, ownExpenseId);
    assertOutsidePositions(outsidePositions, invoice.items.length);
    const outsideGrossCents = outsideGrossCentsOf(
      invoice.items,
      outsidePositions,
    );
    const discount = resolveBusinessDiscount(
      outsidePositions,
      businessDiscount,
      invoice.discount,
      outsideGrossCents,
    );
    return { invoice, outsidePositions, businessDiscount: discount };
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
