import { useState, type RefObject } from 'react';
import type { CashApi } from '../api/cash-api';
import { errorMessage } from '../api/error-message';
import type { InvoicePreview } from '../api/invoice-types';
import type { Expense, ExpenseInput, ExpenseType, Supply } from '../api/types';
import type { StockConfirmEntry } from './ExpenseStockConfirm';
import { fillFromInvoice } from './expense-invoice-draft';
import {
  buildExpenseItems,
  buildExpenseRequest,
  EMPTY_EXPENSE_FORM,
  expenseFormValuesOf,
  expenseItemDraftsOf,
  findExpenseType,
  shiftedAmount,
  type ExpenseFormValues,
  type ExpenseItemDraft,
  type ExpenseRequest,
} from './expense-form-values';
import { saveExpenseRequest } from './save-expense';

interface UseExpenseFormArgs {
  cash: CashApi;
  types: ExpenseType[];
  supplies: Supply[];
  isAdmin: boolean;
  editing: Expense | null;
  onSaved(): void;
  /** Campo que recebe o foco depois de salvar (lançamento em sequência). */
  focusRef: RefObject<HTMLInputElement | null>;
}

export interface PreparedExpense {
  request: ExpenseRequest;
  confirmEntries: StockConfirmEntry[];
}

export interface ExpenseFormState {
  values: ExpenseFormValues;
  items: ExpenseItemDraft[];
  error: string | null;
  saving: boolean;
  newTypeName: string | null;
  setField(field: keyof ExpenseFormValues, value: string): void;
  setItems(items: ExpenseItemDraft[]): void;
  /** Preenche com a nota lida (valor, e tipo/observação se vazios). */
  fillFromInvoice(preview: InvoicePreview): void;
  /** Soma (ou tira) centavos do Valor: o item da nota marcado ou desmarcado como de fora. */
  shiftAmount(deltaCents: number): void;
  /** Valida e monta o pedido + itens que entram no estoque (null se inválido). */
  prepare(
    invoiceFields: Pick<
      ExpenseInput,
      | 'invoiceCode'
      | 'invoicePage'
      | 'outsidePositions'
      | 'businessDiscount'
      | 'invoiceStock'
    >,
    hasInvoice: boolean,
    invoiceConfirmEntries: StockConfirmEntry[],
  ): PreparedExpense | null;
  /** Grava na API; true quando gravou. */
  commit(request: ExpenseRequest): Promise<boolean>;
}

export function useExpenseForm(args: UseExpenseFormArgs): ExpenseFormState {
  const { cash, types, supplies, isAdmin, editing, onSaved, focusRef } = args;
  const [values, setValues] = useState(() =>
    editing ? expenseFormValuesOf(editing, types) : EMPTY_EXPENSE_FORM,
  );
  const [items, setItems] = useState<ExpenseItemDraft[]>(() =>
    expenseItemDraftsOf(editing),
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const setField = (field: keyof ExpenseFormValues, value: string) =>
    setValues((current) => ({ ...current, [field]: value }));

  const fillWithInvoice = (preview: InvoicePreview) =>
    setValues((current) => fillFromInvoice(current, preview, types));

  const shiftAmount = (deltaCents: number) =>
    setValues((current) => ({
      ...current,
      amount: shiftedAmount(current.amount, deltaCents),
    }));

  const prepare = (
    invoiceFields: Pick<
      ExpenseInput,
      | 'invoiceCode'
      | 'invoicePage'
      | 'outsidePositions'
      | 'businessDiscount'
      | 'invoiceStock'
    >,
    hasInvoice: boolean,
    invoiceConfirmEntries: StockConfirmEntry[],
  ): PreparedExpense | null => {
    const built = buildExpenseRequest(values, types);
    if (!built.ok) {
      setError(built.error);
      return null;
    }
    if (hasInvoice) {
      setError(null);
      // Nota no lugar de itens digitados: `items: []` tira os itens (sem ele o back mantinha os
      // dois; revisão de 2026-12-02). Item que já entrou no estoque volta 409 com o nome.
      const dropItems = editing?.items?.length ? { items: [] } : {};
      return {
        request: { ...built.request, ...invoiceFields, ...dropItems },
        confirmEntries: invoiceConfirmEntries,
      };
    }
    const builtItems = buildExpenseItems(
      items,
      supplies,
      isAdmin,
      editing !== null,
    );
    if (!builtItems.ok) {
      setError(builtItems.error);
      return null;
    }
    setError(null);
    const shouldSendItems =
      builtItems.items.length > 0 || Boolean(editing?.items?.length);
    return {
      request: {
        ...built.request,
        ...invoiceFields,
        ...(shouldSendItems ? { items: builtItems.items } : {}),
      },
      confirmEntries: builtItems.confirmEntries,
    };
  };

  const commit = async (request: ExpenseRequest): Promise<boolean> => {
    setSaving(true);
    try {
      await saveExpenseRequest(cash, editing?.id ?? null, request);
      setValues(EMPTY_EXPENSE_FORM);
      setItems([]);
      setError(null);
      onSaved();
      focusRef.current?.focus();
      return true;
    } catch (failure) {
      setError(errorMessage(failure));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const typed = values.typeName.trim();
  const isNew = typed && !findExpenseType(types, typed);
  return {
    values,
    items,
    error,
    saving,
    newTypeName: isNew ? typed : null,
    setField,
    setItems,
    fillFromInvoice: fillWithInvoice,
    shiftAmount,
    prepare,
    commit,
  };
}
