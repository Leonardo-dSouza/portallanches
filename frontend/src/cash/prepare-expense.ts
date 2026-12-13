import type { Expense, ExpenseInput, ExpenseType, Supply } from '../api/types';
import type { StockConfirmEntry } from './ExpenseStockConfirm';
import {
  buildExpenseItems,
  buildExpenseRequest,
  type ExpenseFormValues,
  type ExpenseItemDraft,
  type ExpenseRequest,
} from './expense-form-values';

export type ExpenseInvoiceFields = Pick<
  ExpenseInput,
  | 'invoiceCode'
  | 'invoicePage'
  | 'outsidePositions'
  | 'businessDiscount'
  | 'invoiceStock'
>;

export interface PreparedExpense {
  request: ExpenseRequest;
  confirmEntries: StockConfirmEntry[];
}

/** O formulário do gasto na hora de salvar. */
export interface ExpenseFormSnapshot {
  values: ExpenseFormValues;
  items: ExpenseItemDraft[];
  types: ExpenseType[];
  supplies: Supply[];
  isAdmin: boolean;
  editing: Expense | null;
}

/** A nota da tela: os campos do pedido, se há nota e os itens dela que entram no estoque. */
export interface ExpenseInvoicePart {
  fields: ExpenseInvoiceFields;
  hasInvoice: boolean;
  confirmEntries: StockConfirmEntry[];
}

export type PrepareExpenseResult =
  { ok: true; prepared: PreparedExpense } | { ok: false; error: string };

function withInvoice(
  request: ExpenseRequest,
  editing: Expense | null,
  invoice: ExpenseInvoicePart,
): PreparedExpense {
  // Nota no lugar de itens digitados: `items: []` tira os itens (sem ele o back mantinha os
  // dois; revisão de 2026-12-02). Item que já entrou no estoque volta 409 com o nome.
  const dropItems = editing?.items?.length ? { items: [] } : {};
  return {
    request: { ...request, ...invoice.fields, ...dropItems },
    confirmEntries: invoice.confirmEntries,
  };
}

/** Itens digitados: vão no pedido quando há algum ou quando o gasto em edição tinha itens. */
function withTypedItems(
  request: ExpenseRequest,
  form: ExpenseFormSnapshot,
  fields: ExpenseInvoiceFields,
): PrepareExpenseResult {
  const { editing } = form;
  const built = buildExpenseItems(
    form.items,
    form.supplies,
    form.isAdmin,
    editing !== null,
  );
  if (!built.ok) return built;
  const sendItems = built.items.length > 0 || Boolean(editing?.items?.length);
  const items = sendItems ? { items: built.items } : {};
  return {
    ok: true,
    prepared: {
      request: { ...request, ...fields, ...items },
      confirmEntries: built.confirmEntries,
    },
  };
}

/**
 * Valida o gasto e monta o pedido com a nota ou com os itens digitados, mais a lista do que
 * entra no estoque para a confirmação rápida.
 *
 * @example prepareExpense(form, { fields: {}, hasInvoice: false, confirmEntries: [] }).ok
 */
export function prepareExpense(
  form: ExpenseFormSnapshot,
  invoice: ExpenseInvoicePart,
): PrepareExpenseResult {
  const built = buildExpenseRequest(form.values, form.types);
  if (!built.ok) return built;
  if (!invoice.hasInvoice)
    return withTypedItems(built.request, form, invoice.fields);
  const prepared = withInvoice(built.request, form.editing, invoice);
  return { ok: true, prepared };
}
