import type { UserRole } from '../auth/session-user.js';
import type {
  ExpenseRecord,
  ResolvedExpenseItem,
} from './expense-repository.js';

/** Resumo da nota fiscal guardado na foto do gasto para o histórico. */
export interface ExpenseInvoiceSnapshot {
  vendorName: string;
  outsideCount: number;
}

/** Resumo de um item digitado guardado na foto do gasto para o histórico. */
export interface ExpenseItemSnapshot {
  supplyName: string;
  typedAmount: string;
  packageName: string | null;
  enterStock: boolean;
  amount: string | null;
}

/** Foto do gasto num determinado instante para o histórico. */
export interface ExpenseSnapshot {
  amount: string;
  expenseTypeId: number;
  description: string | null;
  invoice: ExpenseInvoiceSnapshot | null;
  paymentLabel?: string | null;
  items?: ExpenseItemSnapshot[];
}

/** O que cada passo do histórico de gastos grava. */
export type ExpenseEventDetails =
  | { kind: 'CREATED'; expense: ExpenseSnapshot }
  | { kind: 'EDITED'; before: ExpenseSnapshot; after: ExpenseSnapshot }
  | { kind: 'CANCELED'; reason?: string }
  | { kind: 'RESTORED' };

export type ExpenseEventKind = ExpenseEventDetails['kind'];

/** Dados para gravar um evento na mesma transação da mudança. */
export interface ExpenseEventInput {
  userId: number;
  details: ExpenseEventDetails;
}

/** Registro de histórico lido do banco para o pop-up do admin. */
export interface ExpenseEventRecord {
  id: number;
  at: Date;
  userRole: UserRole;
  details: ExpenseEventDetails;
}

/** Resumo de itens para os eventos CREATED/EDITED. */
export function summarizeExpenseItems(
  items: readonly Pick<
    ResolvedExpenseItem,
    'supplyName' | 'typedAmount' | 'packageName' | 'enterStock' | 'amount'
  >[],
): ExpenseItemSnapshot[] | undefined {
  if (items.length === 0) return undefined;
  return items.map((item) => ({
    supplyName: item.supplyName,
    typedAmount: item.typedAmount,
    packageName: item.packageName,
    enterStock: item.enterStock,
    amount: item.amount,
  }));
}

/**
 * Tira uma foto dos campos monitorados do gasto para o histórico.
 *
 * @example snapshotOfExpense(record) // { amount: '120.00', expenseTypeId: 1, ... }
 */
export function snapshotOfExpense(record: ExpenseRecord): ExpenseSnapshot {
  const items = summarizeExpenseItems(record.items);
  return {
    amount: record.amount,
    expenseTypeId: record.expenseTypeId,
    description: record.description,
    invoice: record.invoice
      ? {
          vendorName: record.invoice.vendorName,
          outsideCount: record.invoice.outsideItemCount,
        }
      : null,
    paymentLabel: record.invoice?.paymentLabel ?? null,
    ...(items ? { items } : {}),
  };
}
