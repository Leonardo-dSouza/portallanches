// Contrato público dos gastos (Bloco 6 da refatoração, 2026-12-14): o que outro módulo pode usar daqui.
// Compras troca as marcas "fora da lanchonete" de uma nota pela porta abaixo, na transação dela; o
// ExpensesModule a liga ao adaptador Prisma, o mesmo que o gasto do Caixa usa.
import type { SessionUser } from '../auth/session-user.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { NfceInvoice } from '../nfce/nfce-invoice.js';
import type { InvoiceStockCandidate } from '../purchases/invoice-stock-entry.js';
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
  invoice: NfceInvoice;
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
  start(user: SessionUser, invoice: NfceInvoice): Promise<InvoiceStart>;
  summarize(
    invoice: NfceInvoice,
    choices: InvoiceChoices,
  ): Promise<InvoiceEntrySummary>;
  /** Tipos de gasto ativos, por nome. */
  activeTypes(): Promise<{ id: number; name: string }[]>;
  create(
    user: SessionUser,
    expense: InvoiceExpense,
  ): Promise<{ id: number; amount: string }>;
}
