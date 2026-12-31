// Contrato público dos gastos (Bloco 6 da refatoração, 2026-12-14): o que outro módulo pode usar daqui.
// Compras troca as marcas "fora da lanchonete" de uma nota pela porta abaixo, na transação dela; o
// ExpensesModule a liga ao adaptador Prisma, o mesmo que o gasto do Caixa usa.
import type { SessionUser } from '../auth/session-user.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { PurchaseDocument } from '../nfce/nfce-invoice.js';
import type {
  InvoiceStockCandidate,
  InvoiceSupplyLink,
} from '../purchases/invoice-stock-entry.js';
import type { AfterExpenseSaved } from './expense-repository.js';
import type { ItemDiscount } from './outside-items.js';

export type { ItemDiscount } from './outside-items.js';

export const OUTSIDE_MARKS_WRITER = Symbol('OUTSIDE_MARKS_WRITER');

/** Marcas dos itens de uma nota: tudo da lanchonete, menos as posições de fora. */
export interface OutsideMarksWriter {
  replace(
    tx: Prisma.TransactionClient,
    items: Prisma.PurchaseInvoiceItemWhereInput,
    positions: number[],
  ): Promise<void>;
  /** Troca os descontos dos itens (2026-12-19) e refaz o custo dos lotes já lançados deles. */
  replaceDiscounts(
    tx: Prisma.TransactionClient,
    items: Prisma.PurchaseInvoiceItemWhereInput,
    discounts: ItemDiscount[],
  ): Promise<void>;
}

export const INVOICE_EXPENSE_ENTRY = Symbol('INVOICE_EXPENSE_ENTRY');

/** O que a pessoa escolheu para os itens da nota. */
export interface InvoiceChoices {
  outsidePositions: number[];
  itemDiscounts: ItemDiscount[];
  /** Ligações escolhidas e ainda não gravadas; ganham das gravadas (2026-12-31). */
  links: InvoiceSupplyLink[];
}

/** O gasto que a nota vai virar com as escolhas dadas. */
export interface InvoiceEntrySummary {
  vendorName: string;
  /** Valor da lanchonete, 2 casas: o `amount` do gasto. */
  businessAmount: string;
  stockCandidates: InvoiceStockCandidate[];
  /** Itens da lanchonete sem ligação com insumo. */
  unlinkedPositions: number[];
}

/** Ponto de partida das escolhas, com o que se sabe do mercado. */
export interface InvoiceStart {
  outsidePositions: number[];
  /** Nulo: mercado novo ou tipo inativo. */
  expenseTypeId: number | null;
  description: string;
  businessDate: string;
}

/** Nota já lida, com as escolhas, pronta para virar gasto. */
export interface InvoiceExpense {
  invoice: PurchaseDocument;
  expenseTypeId: number;
  description: string;
  amount: string;
  choices: InvoiceChoices;
  stockPositions: number[];
  businessDate: string;
}

/** Lançamento de gasto com nota já lida (notas pelo WhatsApp, 2026-12-23): nunca consulta a SEFAZ. */
export interface InvoiceExpenseEntry {
  /** 409 com o gasto e a noite se a nota já foi lançada. */
  assertUnused(accessKey: string): Promise<void>;
  start(user: SessionUser, invoice: PurchaseDocument): Promise<InvoiceStart>;
  summarize(
    invoice: PurchaseDocument,
    choices: InvoiceChoices,
  ): Promise<InvoiceEntrySummary>;
  /** Tipos de gasto ativos, por nome. */
  activeTypes(): Promise<{ id: number; name: string }[]>;
  /** `afterSaved` roda na transação do gasto: se falhar, nada fica gravado. */
  create(
    user: SessionUser,
    expense: InvoiceExpense,
    afterSaved?: AfterExpenseSaved,
  ): Promise<{ id: number; amount: string }>;
}

export const MANUAL_EXPENSE_ENTRY = Symbol('MANUAL_EXPENSE_ENTRY');

/** Insumo que a venda baixa: o que pode entrar no estoque por um gasto. */
export interface ControlledSupply {
  id: number;
  name: string;
  countUnit: string;
  packages: { name: string; quantity: string }[];
}

export interface ManualExpenseItem {
  supplyId: number;
  typedAmount: string;
  packageName: string | null;
  amount: string | null;
}

/** Gasto sem nota pronto para gravar. */
export interface ManualExpense {
  expenseTypeId: number;
  description: string;
  /** O que saiu do bolso, com 2 casas. */
  amount: string;
  /** Cada um entra no estoque. Vazio: só o gasto. */
  items: ManualExpenseItem[];
  businessDate: string;
}

export interface ExpenseNight {
  businessDate: string;
  closed: boolean;
  /** Soma dos gastos não cancelados, 2 casas. */
  total: string;
}

/** Lançamento de gasto sem nota, com ou sem entrada no estoque (bot do WhatsApp, 2026-12-28). */
export interface ManualExpenseEntry {
  /** Tipos ativos, do mais usado nos últimos 90 dias para o menos. */
  activeTypes(): Promise<{ id: number; name: string }[]>;
  /** Ativos, do mais comprado para o menos. */
  controlledSupplies(): Promise<ControlledSupply[]>;
  /** O último gasto não cancelado desse insumo ou, sem insumo, com essa descrição. */
  lastLike(like: {
    supplyId: number | null;
    item: string;
  }): Promise<{ expenseTypeId: number; description: string | null } | null>;
  /** Sem data, a noite em andamento pela regra do Caixa. Não cria o fechamento. */
  night(user: SessionUser, businessDate?: string): Promise<ExpenseNight>;
  /** As mesmas conferências e a mesma gravação da tela. */
  create(
    user: SessionUser,
    expense: ManualExpense,
    afterSaved: AfterExpenseSaved,
  ): Promise<{ id: number; amount: string }>;
}
