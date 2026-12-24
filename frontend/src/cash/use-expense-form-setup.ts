import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useApi } from '../api/api-context';
import type { CashApi } from '../api/cash-api';
import { createInvoiceApi } from '../api/invoice-api';
import type {
  InvoicePreview,
  InvoiceStockCandidate,
} from '../api/invoice-types';
import { createSupplyApi } from '../api/supply-api';
import type { Expense, Supply } from '../api/types';
import { useAuth } from '../auth/auth-context';
import {
  useChangedSinceOpen,
  useReportDraft,
} from '../cash-layout/cash-layout-context';
import type { OutsideMarks } from '../purchases/outside-items';
import {
  invoiceCardOf,
  invoiceFields,
  outsideCentsOf,
} from './expense-invoice-draft';
import type { ExpenseRequest } from './expense-form-values';
import type { StockConfirmEntry } from './ExpenseStockConfirm';
import {
  stockCandidatesOf,
  useKeptInvoiceStock,
  type KeptInvoiceStock,
} from './kept-invoice-stock';
import type { CashDay } from './use-cash-day';
import { useExpenseForm, type ExpenseFormState } from './use-expense-form';
import {
  useInvoiceReader,
  type InvoiceReaderState,
} from './use-invoice-reader';
import {
  useInvoiceStockChoices,
  type InvoiceStockChoices,
} from './use-invoice-stock-choices';

/** O que o formulário de gasto recebe da tela do Caixa. */
export interface ExpenseFormSetupInput {
  cash: CashApi;
  day: CashDay;
  editing: Expense | null;
  isLive: boolean;
  onSaved(): void;
}

/** Gasto pronto, esperando o "sim" da janela que lista o que entra no estoque. */
export interface PendingStockConfirm {
  request: ExpenseRequest;
  entries: StockConfirmEntry[];
}

/** O que as ações do formulário leem do render (o mesmo que as closures liam antes). */
interface ExpenseFormContext {
  form: ExpenseFormState;
  reader: InvoiceReaderState;
  choices: InvoiceStockChoices;
  stockCandidates: InvoiceStockCandidate[];
  setPendingConfirm(pending: PendingStockConfirm | null): void;
}

export interface ExpenseFormSetup extends ExpenseFormContext {
  typeRef: RefObject<HTMLInputElement | null>;
  amountRef: RefObject<HTMLInputElement | null>;
  isAdmin: boolean;
  supplies: Supply[];
  keptStock: KeptInvoiceStock;
  pendingConfirm: PendingStockConfirm | null;
  submit(): Promise<void>;
  commit(request: ExpenseRequest): Promise<void>;
  changeOutside(marks: OutsideMarks): void;
  loadKeptStock(): Promise<void>;
}

function useActiveSupplies() {
  const api = useApi();
  const [supplies, setSupplies] = useState<Supply[]>([]);
  useEffect(() => {
    let current = true;
    createSupplyApi(api)
      .listSupplies()
      .then(
        (list) => {
          if (current) setSupplies(list.filter((s) => s.active));
        },
        () => {
          // Sem lista de insumos (ex.: teste isolado sem rota), o restante do formulário segue utilizável.
        },
      );
    return () => {
      current = false;
    };
  }, [api]);
  return supplies;
}

async function commitExpense(ctx: ExpenseFormContext, request: ExpenseRequest) {
  const saved = await ctx.form.commit(request);
  ctx.setPendingConfirm(null);
  if (!saved) return;
  ctx.reader.reset();
  ctx.choices.clear();
}

async function submitExpense(ctx: ExpenseFormContext) {
  if (ctx.reader.blockUnreadCode()) return;
  const selection = ctx.choices.selectionOf(ctx.stockCandidates);
  const fields = {
    ...invoiceFields(ctx.reader.draft),
    ...(selection.invoiceStock ? { invoiceStock: selection.invoiceStock } : {}),
  };
  const prepared = ctx.form.prepare({
    fields,
    hasInvoice: invoiceCardOf(ctx.reader.draft) !== null,
    confirmEntries: selection.confirmEntries,
  });
  if (!prepared) return;
  if (prepared.confirmEntries.length > 0) {
    const { request, confirmEntries: entries } = prepared;
    ctx.setPendingConfirm({ request, entries });
    return;
  }
  await commitExpense(ctx, prepared.request);
}

// Marcar um item de fora tira o total dele do Valor; desmarcar devolve (2026-10-25).
function changeOutside(ctx: ExpenseFormContext, marks: OutsideMarks) {
  ctx.form.shiftAmount(outsideCentsOf(ctx.reader.draft) - marks.cents);
  ctx.reader.setOutside(marks);
}

function useExpenseCore(input: ExpenseFormSetupInput) {
  const typeRef = useRef<HTMLInputElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const isAdmin = useAuth().user?.role === 'ADMIN';
  const supplies = useActiveSupplies();
  const form = useExpenseForm({
    focusRef: typeRef,
    cash: input.cash,
    types: input.day.expenseTypes,
    supplies,
    isAdmin,
    editing: input.editing,
    onSaved: input.onSaved,
  });
  return { isAdmin, supplies, form, typeRef, amountRef };
}

interface ExpenseInvoiceWiring {
  editing: Expense | null;
  form: ExpenseFormState;
  choices: InvoiceStockChoices;
  amountRef: RefObject<HTMLInputElement | null>;
}

function useExpenseInvoice(wiring: ExpenseInvoiceWiring): InvoiceReaderState {
  const { form, choices, amountRef } = wiring;
  const api = useApi();
  const invoices = useMemo(() => createInvoiceApi(api), [api]);
  const onRead = (preview: InvoicePreview) => {
    form.fillFromInvoice(preview);
    choices.startWith(preview.stockCandidates ?? []);
    // Lida a nota, o caixa confere o valor e o Enter já salva.
    amountRef.current?.focus();
  };
  return useInvoiceReader({ invoices, editing: wiring.editing, onRead });
}

/** O link colado e a nota lida também se perdem: contam como lançamento pela metade. */
function useExpenseDraftReport(
  { values, items }: ExpenseFormState,
  { draft, code }: InvoiceReaderState,
): void {
  useReportDraft(useChangedSinceOpen({ values, items, draft, code }));
}

function expenseActions(ctx: ExpenseFormContext, keptStock: KeptInvoiceStock) {
  return {
    submit: () => submitExpense(ctx),
    commit: (request: ExpenseRequest) => commitExpense(ctx, request),
    changeOutside: (marks: OutsideMarks) => changeOutside(ctx, marks),
    loadKeptStock: async () => {
      const found = await keptStock.load();
      if (found) ctx.choices.startWith(found);
    },
  };
}

/**
 * O formulário de gasto sem o JSX: campos, nota lida, marcas de estoque, confirmação e as ações
 * de salvar.
 *
 * @example const setup = useExpenseFormSetup({ cash, day, editing, isLive, onSaved });
 */
export function useExpenseFormSetup(
  input: ExpenseFormSetupInput,
): ExpenseFormSetup {
  const core = useExpenseCore(input);
  const choices = useInvoiceStockChoices(input.isLive);
  const reader = useExpenseInvoice({
    editing: input.editing,
    form: core.form,
    choices,
    amountRef: core.amountRef,
  });
  useExpenseDraftReport(core.form, reader);
  const keptStock = useKeptInvoiceStock(input.cash, input.editing);
  const [pendingConfirm, setPendingConfirm] =
    useState<PendingStockConfirm | null>(null);
  const ctx: ExpenseFormContext = {
    form: core.form,
    reader,
    choices,
    setPendingConfirm,
    stockCandidates: stockCandidatesOf(reader.draft, keptStock.candidates),
  };
  const held = { keptStock, pendingConfirm };
  return { ...ctx, ...core, ...held, ...expenseActions(ctx, keptStock) };
}
