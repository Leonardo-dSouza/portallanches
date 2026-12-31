import { Inject, Injectable } from '@nestjs/common';
import type { SessionUser } from '../auth/session-user.js';
import { CLOSING_LOOKUP, type ClosingLookup } from '../closing/closing.api.js';
import { formatCents, toCents } from '../common/money.js';
import type { PurchaseDocument, NfceItem } from '../nfce/nfce-invoice.js';
import {
  buildStockCandidates,
  withChosenLinks,
  type InvoiceSupplyLink,
} from '../purchases/invoice-stock-entry.js';
import { ExpenseInvoiceReader } from './expense-invoice-reader.js';
import {
  EXPENSE_INVOICE_REPOSITORY,
  type ExpenseInvoiceRepository,
} from './expense-invoice-repository.js';
import { ExpenseInvoiceService } from './expense-invoice.service.js';
import { ExpenseTypeService } from './expense-type.service.js';
import type { AfterExpenseSaved } from './expense-repository.js';
import { ExpenseService } from './expense.service.js';
import type {
  InvoiceChoices,
  InvoiceEntrySummary,
  InvoiceExpense,
  InvoiceExpenseEntry,
  InvoiceStart,
} from './expenses.api.js';
import {
  calculateInvoiceSplit,
  checkedBusinessDiscount,
  outsideGrossCentsOf,
  withItemDiscounts,
} from './outside-items.js';
import { cnpjRootOf, vendorDisplayName } from './vendor-display.js';

/** Resume e grava o gasto de uma nota já lida, com as regras do Caixa e sem consultar a SEFAZ. */
@Injectable()
export class InvoiceExpenseEntryService implements InvoiceExpenseEntry {
  constructor(
    @Inject(ExpenseService) private readonly expenses: ExpenseService,
    @Inject(ExpenseInvoiceService)
    private readonly previews: ExpenseInvoiceService,
    @Inject(ExpenseInvoiceReader) private readonly reader: ExpenseInvoiceReader,
    @Inject(ExpenseTypeService) private readonly types: ExpenseTypeService,
    @Inject(EXPENSE_INVOICE_REPOSITORY)
    private readonly invoices: ExpenseInvoiceRepository,
    @Inject(CLOSING_LOOKUP) private readonly closings: ClosingLookup,
  ) {}

  assertUnused(accessKey: string): Promise<void> {
    return this.reader.assertUnused(accessKey);
  }

  /**
   * Escolhas iniciais da nota, como o Caixa preenche o gasto (`fillFromInvoice` no front).
   *
   * @example (await entry.start(user, invoice)).expenseTypeId // 3, ou null em mercado novo
   */
  async start(
    user: SessionUser,
    invoice: PurchaseDocument,
  ): Promise<InvoiceStart> {
    const [preview, types, closing] = await Promise.all([
      this.previews.previewOf(invoice),
      this.activeTypes(),
      this.closings.getFor(user),
    ]);
    const { suggestion, vendorName, outsidePositions } = preview;
    const type = types.find(({ id }) => id === suggestion?.expenseTypeId);
    return {
      outsidePositions,
      expenseTypeId: type?.id ?? null,
      description: suggestion?.description ?? vendorName,
      businessDate: closing.businessDate,
    };
  }

  /**
   * O gasto que a nota vira com as escolhas: valor da lanchonete, estoque e itens sem ligação.
   *
   * @example (await entry.summarize(invoice, { outsidePositions: [2], itemDiscounts: [], links: [] })).businessAmount
   */
  async summarize(
    invoice: PurchaseDocument,
    choices: InvoiceChoices,
  ): Promise<InvoiceEntrySummary> {
    const { outsidePositions } = choices;
    const { items } = invoice;
    const businessAmount = businessAmountOf(invoice, choices);
    const { vendorName, links: stored } = await this.vendorOf(invoice);
    const links = withChosenLinks(stored, choices.links);
    return {
      vendorName,
      businessAmount,
      stockCandidates: buildStockCandidates(items, outsidePositions, links),
      unlinkedPositions: unlinkedPositionsOf(items, outsidePositions, links),
    };
  }

  async activeTypes(): Promise<{ id: number; name: string }[]> {
    const types = await this.types.list();
    return types
      .filter((type) => type.active)
      .map(({ id, name }) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }

  /**
   * Grava o gasto da nota já lida; estoque sem validade (o bot não pergunta).
   *
   * @example await entry.create(user, expense) // { id: 152, amount: '370.50' }
   */
  async create(
    user: SessionUser,
    expense: InvoiceExpense,
    afterSaved?: AfterExpenseSaved,
  ): Promise<{ id: number; amount: string }> {
    const { invoice, choices, businessDate } = expense;
    const body = {
      expenseTypeId: expense.expenseTypeId,
      description: expense.description,
      amount: expense.amount,
      outsidePositions: choices.outsidePositions,
      itemDiscounts: choices.itemDiscounts,
      invoiceStock: expense.stockPositions.map((position) => ({ position })),
    };
    const { id, amount } = await this.expenses.createFromInvoice(
      user,
      { invoice, links: choices.links },
      body,
      businessDate,
      afterSaved,
    );
    return { id, amount };
  }

  private async vendorOf(
    invoice: PurchaseDocument,
  ): Promise<{ vendorName: string; links: InvoiceSupplyLink[] }> {
    const cnpjRoot = cnpjRootOf(invoice.issuerCnpj);
    const codes = invoice.items.map((item) => item.code);
    const [nickname, links] = await Promise.all([
      this.invoices.findVendorNickname(cnpjRoot),
      this.invoices.findStockLinks(cnpjRoot, codes),
    ]);
    const legalName = invoice.issuerName;
    return { vendorName: vendorDisplayName({ nickname, legalName }), links };
  }
}

/** O "a pagar" menos os itens de fora, com o desconto dividido como no Caixa. */
function businessAmountOf(
  invoice: PurchaseDocument,
  { outsidePositions, itemDiscounts }: InvoiceChoices,
): string {
  const businessDiscount = checkedBusinessDiscount(
    withItemDiscounts(invoice.items, itemDiscounts),
    outsidePositions,
    invoice.discount,
  );
  const { businessCents } = calculateInvoiceSplit({
    amountDueCents: toCents(invoice.amountDue),
    outsideGrossCents: outsideGrossCentsOf(invoice.items, outsidePositions),
    discountCents: toCents(invoice.discount),
    businessDiscountCents: toCents(businessDiscount),
  });
  return formatCents(businessCents);
}

/** Ligado a insumo sem controle de estoque não conta: a ligação existe, só não dá baixa. */
function unlinkedPositionsOf(
  items: readonly NfceItem[],
  outsidePositions: readonly number[],
  links: readonly InvoiceSupplyLink[],
): number[] {
  const linked = new Set(links.map((link) => link.code));
  return items
    .filter(({ position }) => !outsidePositions.includes(position))
    .filter(({ code }) => !linked.has(code))
    .map(({ position }) => position);
}
