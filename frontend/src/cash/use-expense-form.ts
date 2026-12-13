import { useState, type RefObject } from 'react';
import type { CashApi } from '../api/cash-api';
import type { InvoicePreview } from '../api/invoice-types';
import type { Expense, ExpenseType, Supply } from '../api/types';
import { fillFromInvoice } from './expense-invoice-draft';
import {
  EMPTY_EXPENSE_FORM,
  expenseFormValuesOf,
  expenseItemDraftsOf,
  findExpenseType,
  shiftedAmount,
  type ExpenseFormValues,
  type ExpenseItemDraft,
  type ExpenseRequest,
} from './expense-form-values';
import {
  prepareExpense,
  type ExpenseInvoicePart,
  type PreparedExpense,
} from './prepare-expense';
import { saveExpenseRequest } from './save-expense';
import { useSubmitState } from './use-submit-state';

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
  prepare(invoice: ExpenseInvoicePart): PreparedExpense | null;
  /** Grava na API; true quando gravou. */
  commit(request: ExpenseRequest): Promise<boolean>;
}

type ExpenseFields = Pick<
  ExpenseFormState,
  | 'values'
  | 'items'
  | 'setField'
  | 'setItems'
  | 'fillFromInvoice'
  | 'shiftAmount'
> & { clear(): void };

/** Os campos do gasto: os do cabeçalho e os itens digitados. */
function useExpenseFields(
  editing: Expense | null,
  types: ExpenseType[],
): ExpenseFields {
  const [values, setValues] = useState(() =>
    editing ? expenseFormValuesOf(editing, types) : EMPTY_EXPENSE_FORM,
  );
  const [items, setItems] = useState(() => expenseItemDraftsOf(editing));
  const update = (change: (current: ExpenseFormValues) => ExpenseFormValues) =>
    setValues(change);
  return {
    values,
    items,
    setItems,
    setField: (field, value) => update((v) => ({ ...v, [field]: value })),
    fillFromInvoice: (preview) =>
      update((v) => fillFromInvoice(v, preview, types)),
    shiftAmount: (deltaCents) =>
      update((v) => ({ ...v, amount: shiftedAmount(v.amount, deltaCents) })),
    clear: () => {
      setValues(EMPTY_EXPENSE_FORM);
      setItems([]);
    },
  };
}

function newTypeNameOf(
  values: ExpenseFormValues,
  types: ExpenseType[],
): string | null {
  const typed = values.typeName.trim();
  return typed && !findExpenseType(types, typed) ? typed : null;
}

type ExpenseSubmit = Pick<
  ExpenseFormState,
  'error' | 'saving' | 'prepare' | 'commit'
>;

async function saveAndReset(
  args: UseExpenseFormArgs,
  request: ExpenseRequest,
  clear: () => void,
): Promise<void> {
  await saveExpenseRequest(args.cash, args.editing?.id ?? null, request);
  clear();
  args.onSaved();
  args.focusRef.current?.focus();
}

/** Validar (`prepare`) e gravar (`commit`): gravou, o formulário volta vazio e o foco ao topo. */
function useExpenseSubmit(
  args: UseExpenseFormArgs,
  fields: Pick<ExpenseFormState, 'values' | 'items'>,
  clear: () => void,
): ExpenseSubmit {
  const submitting = useSubmitState();
  const prepare = (invoice: ExpenseInvoicePart) => {
    const result = prepareExpense({ ...args, ...fields }, invoice);
    submitting.setError(result.ok ? null : result.error);
    return result.ok ? result.prepared : null;
  };
  const commit = (request: ExpenseRequest) =>
    submitting.run(async () => {
      await saveAndReset(args, request, clear);
      submitting.setError(null);
    });
  return { error: submitting.error, saving: submitting.busy, prepare, commit };
}

export function useExpenseForm(args: UseExpenseFormArgs): ExpenseFormState {
  const { clear, ...fields } = useExpenseFields(args.editing, args.types);
  const submit = useExpenseSubmit(args, fields, clear);
  const newTypeName = newTypeNameOf(fields.values, args.types);
  return { ...fields, ...submit, newTypeName };
}
