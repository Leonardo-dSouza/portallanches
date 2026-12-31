import type { Prisma } from '../generated/prisma/client.js';
import type { PurchaseDocument } from '../nfce/nfce-invoice.js';
import type { ItemDiscount } from './outside-items.js';
import type {
  InvoiceSupplyLink,
  PlannedInvoiceStockLot,
  StockInvoiceItem,
} from '../purchases/invoice-stock-entry.js';
import type {
  ExpenseEventInput,
  ExpenseEventRecord,
} from './expense-events.js';

export const EXPENSE_REPOSITORY = Symbol('EXPENSE_REPOSITORY');

export interface ExpenseData {
  expenseTypeId: number;
  description: string | null;
  amount: string;
}

/** Insumo carregado para validar e converter os itens digitados no gasto. */
export interface ExpenseSupply {
  id: number;
  name: string;
  countUnit: string;
  active: boolean;
  deductOnSale: boolean;
  unitCost: string | null;
  packages: { name: string; quantity: string }[];
}

/** Item já validado, com quantidade convertida e valor preenchido, pronto para gravar. */
export interface ResolvedExpenseItem {
  position: number;
  supplyId: number;
  supplyName: string;
  countUnit: string;
  typedAmount: string;
  packageName: string | null;
  quantity: string;
  amount: string | null;
  expiresOn: string | null;
  enterStock: boolean;
}

export interface ExpenseItemRecord extends ResolvedExpenseItem {
  id: number;
}

/** Resumo da nota presa ao gasto, para a lista (o detalhe com os itens vem à parte). */
export interface ExpenseInvoiceSummary {
  id: number;
  /** Apelido do mercado ou, sem apelido, a razão social. */
  vendorName: string;
  issuedAt: string;
  itemCount: number;
  /** Itens fora da lanchonete (2026-10-25), para o selo "20 itens · 3 fora". */
  outsideItemCount: number;
  /** Soma das linhas de fora, para a dica do Valor na edição ("fora: R$ 14,67"). */
  outsideTotal: string;
  amountDue: string;
  paymentLabel?: string | null;
  stockEnteredAt?: string | null;
}

/** Dados da nota mantida no gasto usados para planejar os lotes na edição. */
export interface InvoiceStockTargetData {
  invoiceId: number;
  cnpjRoot: string;
  stockEnteredAt: Date | null;
  items: (StockInvoiceItem & { outsideBusiness: boolean })[];
}

export interface ExpenseRecord extends ExpenseData {
  id: number;
  closingId: number;
  createdById: number;
  invoice: ExpenseInvoiceSummary | null;
  items: ExpenseItemRecord[];
  priceReview: boolean;
  canceledAt: Date | null;
  canceledById: number | null;
  /** Desconto da nota para validação interna ao manter a nota na edição. */
  invoiceDiscount?: string;
  /** Linhas da nota para recalcular o desconto da lanchonete ao manter a nota na edição. */
  invoiceItems?: {
    position: number;
    total: string;
    discount: string;
    outsideBusiness: boolean;
  }[];
}

/**
 * Nota lida para prender ao gasto, com as posições dos itens fora da lanchonete, os descontos dos
 * itens (2026-12-19) e o desconto da lanchonete calculado deles.
 */
export interface AttachedInvoice {
  invoice: PurchaseDocument;
  outsidePositions: number[];
  businessDiscount: string;
  itemDiscounts: ItemDiscount[];
}

/**
 * O que acontece com a nota do gasto ao salvar a edição. Na nota mantida, `outsidePositions`
 * troca as marcas, `itemDiscounts` troca os descontos dos itens e `businessDiscount` (recalculado
 * quando um dos dois vem) troca a divisão do desconto; ausente, ficam os de antes.
 */
export type ExpenseInvoiceChange =
  | {
      kind: 'keep';
      outsidePositions?: number[];
      itemDiscounts?: ItemDiscount[];
      businessDiscount?: string;
    }
  | { kind: 'remove' }
  | ({ kind: 'attach' } & AttachedInvoice);

/** Passo de quem lança o gasto, na mesma transação e depois de tudo gravado. Se lançar erro, nada fica. */
export type AfterExpenseSaved = (
  tx: Prisma.TransactionClient,
  expenseId: number,
) => Promise<void>;

export interface ExpenseRepository {
  /** Insumos pedidos com embalagens e custo base para validar os itens do gasto. */
  findExpenseSupplies(ids: number[]): Promise<ExpenseSupply[]>;
  /** Último preço unitário (`amount ÷ quantity`) de gasto ativo por insumo. */
  findLastSupplyUnitPrices(
    supplyIds: number[],
  ): Promise<ReadonlyMap<number, string>>;
  /** Ligações dos itens da nota a insumos do estoque para validar `invoiceStock`. */
  findInvoiceStockLinks(
    cnpjRoot: string,
    codes: string[],
  ): Promise<InvoiceSupplyLink[]>;
  /** Dados da nota presa ao gasto para lançar os itens no estoque na edição. */
  findInvoiceStockData(
    expenseId: number,
  ): Promise<InvoiceStockTargetData | null>;
  /** Grava o gasto, seus itens/lotes e, se houver, a nota com os itens e o mercado, numa operação só. */
  create(
    closingId: number,
    createdById: number,
    data: ExpenseData,
    invoice: AttachedInvoice | null,
    event?: ExpenseEventInput,
    items?: ResolvedExpenseItem[],
    invoiceStockLots?: PlannedInvoiceStockLot[],
    afterSaved?: AfterExpenseSaved,
  ): Promise<ExpenseRecord>;
  findById(id: number): Promise<ExpenseRecord | null>;
  update(
    id: number,
    data: ExpenseData,
    invoice: ExpenseInvoiceChange,
    event?: ExpenseEventInput,
    items?: ResolvedExpenseItem[],
    userId?: number,
    invoiceStockLots?: PlannedInvoiceStockLot[],
  ): Promise<ExpenseRecord>;
  cancel(
    id: number,
    canceledById: number,
    at: Date,
    event: ExpenseEventInput,
  ): Promise<ExpenseRecord>;
  restore(id: number, event: ExpenseEventInput): Promise<ExpenseRecord>;
  listEvents(expenseId: number): Promise<ExpenseEventRecord[]>;
  /** Apaga o gasto e a nota dele junto. */
  delete(id: number): Promise<void>;
  listByClosing(closingId: number): Promise<ExpenseRecord[]>;
}
