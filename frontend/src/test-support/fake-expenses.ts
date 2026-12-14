import { ApiError, type HttpMethod } from '../api/api-client';
import type { ExpenseEvent, ExpenseSnapshot } from '../api/expense-event-types';
import type {
  Expense,
  ExpenseItemInput,
  ExpenseItemRecord,
  InvoiceStockCandidate,
  InvoiceStockChoice,
  UserRole,
} from '../api/types';
import { multiplyQuantities } from '../api/quantity';
import {
  fakeSavedInvoice,
  type FakeExpenseStore,
} from './fake-expense-invoices';
import { savedInto } from './fake-lists';

const ACTION_ROUTE =
  /^\/expenses\/(\d+)\/(cancel|restore|events|invoice-stock-candidates)$/;
const CANCELED_AT = '2026-11-08T13:00:00Z';

function snapshotOf(expense: Expense): ExpenseSnapshot {
  return {
    amount: expense.amount,
    expenseTypeId: expense.expenseTypeId,
    description: expense.description,
    invoice: expense.invoice
      ? {
          vendorName: expense.invoice.vendorName,
          outsideCount: expense.invoice.outsideItemCount,
        }
      : null,
  };
}

function recordEvent(
  store: FakeExpenseStore,
  expenseId: number,
  event: Omit<ExpenseEvent, 'id' | 'at' | 'userRole'>,
): void {
  store.expenseEvents ??= {};
  const list = store.expenseEvents[expenseId] ?? [];
  list.push({
    id: list.length + 1,
    at: new Date().toISOString(),
    userRole: store.role ?? 'CAIXA',
    ...event,
  });
  store.expenseEvents[expenseId] = list;
}

function handleCancel(store: FakeExpenseStore, id: number): Expense {
  const expense = store.expenses.find((e) => e.id === id);
  if (!expense) throw new ApiError(404, `Gasto ${id} não encontrado`);
  if (expense.canceledAt)
    throw new ApiError(409, `Gasto #${id} já cancelado: esperado gasto ativo`);
  const canceled: Expense = {
    ...expense,
    canceledAt: CANCELED_AT,
    canceledById: 1,
  };
  store.expenses = savedInto(store.expenses, canceled, 'PUT');
  recordEvent(store, id, { details: { kind: 'CANCELED' } });
  return canceled;
}

function handleRestore(store: FakeExpenseStore, id: number): Expense {
  if (store.role !== 'ADMIN')
    throw new ApiError(403, 'Acesso restrito ao administrador');
  const expense = store.expenses.find((e) => e.id === id);
  if (!expense) throw new ApiError(404, `Gasto ${id} não encontrado`);
  if (!expense.canceledAt)
    throw new ApiError(
      409,
      `Gasto #${id} não está cancelado: esperado um gasto cancelado`,
    );
  const restored: Expense = {
    ...expense,
    canceledAt: null,
    canceledById: null,
  };
  store.expenses = savedInto(store.expenses, restored, 'PUT');
  recordEvent(store, id, { details: { kind: 'RESTORED' } });
  return restored;
}

function handleEvents(store: FakeExpenseStore, id: number): ExpenseEvent[] {
  if (store.role !== 'ADMIN')
    throw new ApiError(403, 'Acesso restrito ao administrador');
  return store.expenseEvents?.[id] ?? [];
}

/** Como o backend: nota já lançada ou gasto sem nota não tem candidato. */
function handleStockCandidates(
  store: FakeExpenseStore,
  id: number,
): { stockCandidates: InvoiceStockCandidate[] } {
  const expense = store.expenses.find((e) => e.id === id);
  if (!expense) throw new ApiError(404, `Gasto ${id} não encontrado`);
  if (!expense.invoice || expense.invoice.stockEnteredAt)
    return { stockCandidates: [] };
  return { stockCandidates: store.invoiceStockCandidates?.[id] ?? [] };
}

/**
 * `/expenses` do fake: lista, cancela, restaura, histórico e grava como o backend.
 *
 * @example fakeExpenseRoute(api, 'POST', '/expenses/1/cancel', 1, {})
 */
export function fakeExpenseRoute(
  store: FakeExpenseStore,
  method: HttpMethod,
  path: string,
  id: number,
  body: Record<string, unknown>,
): unknown {
  const action = ACTION_ROUTE.exec(path);
  if (action) {
    const actionId = Number(action[1]);
    const op = action[2];
    if (op === 'cancel') return handleCancel(store, actionId);
    if (op === 'restore') return handleRestore(store, actionId);
    if (op === 'events') return handleEvents(store, actionId);
    if (op === 'invoice-stock-candidates')
      return handleStockCandidates(store, actionId);
  }
  if (method === 'GET')
    return store.expenses.map((e) => expenseViewFor(store.role, e));
  if (method === 'DELETE') {
    return handleCancel(store, id);
  }
  return expenseViewFor(store.role, saveExpense(store, method, id, body));
}

function expenseViewFor(role: UserRole | undefined, expense: Expense): Expense {
  if (role === 'ADMIN') return expense;
  const { priceReview: _pr, items, ...rest } = expense;
  if (!items) return rest;
  return {
    ...rest,
    items: items.map(({ amount: _amount, ...item }) => item),
  };
}

type FakeSupply = NonNullable<FakeExpenseStore['supplies']>[number];

/** Embalagem escolhida: a quantidade é o digitado vezes o conteúdo dela. */
function fakeItemQuantity(
  item: ExpenseItemInput,
  supply: FakeSupply | undefined,
): ExpenseItemRecord['quantity'] {
  const pack = item.packageName
    ? supply?.packages.find((p) => p.name === item.packageName)
    : undefined;
  if (!pack) return item.typedAmount;
  return (
    multiplyQuantities(item.typedAmount, pack.quantity) ?? item.typedAmount
  );
}

/** Só o admin manda o valor do item; o caixa mantém o gravado. */
function fakeItemAmount(
  store: FakeExpenseStore,
  item: ExpenseItemInput,
  prevSame: ExpenseItemRecord | undefined,
): ExpenseItemRecord['amount'] {
  if (store.role === 'ADMIN') return item.amount ?? prevSame?.amount ?? null;
  return prevSame?.amount ?? null;
}

function fakeExpenseItem(
  store: FakeExpenseStore,
  item: ExpenseItemInput,
  idx: number,
  prevSame: ExpenseItemRecord | undefined,
): ExpenseItemRecord {
  const supply = store.supplies?.find((s) => s.id === item.supplyId);
  return {
    id: prevSame?.id ?? store.takeId(),
    position: idx + 1,
    supplyId: item.supplyId,
    supplyName: supply?.name ?? `Insumo ${item.supplyId}`,
    countUnit: supply?.countUnit ?? 'un',
    typedAmount: item.typedAmount,
    packageName: item.packageName,
    quantity: fakeItemQuantity(item, supply),
    amount: fakeItemAmount(store, item, prevSame),
    expiresOn: item.expiresOn,
    enterStock: item.enterStock,
  };
}

function resolveFakeItems(
  store: FakeExpenseStore,
  rawItems: ExpenseItemInput[] | undefined,
  previous: Expense | undefined,
): ExpenseItemRecord[] | undefined {
  if (rawItems === undefined) return previous?.items;
  return rawItems.map((item, idx) =>
    fakeExpenseItem(store, item, idx, previous?.items?.[idx]),
  );
}

function saveExpense(
  store: FakeExpenseStore,
  method: HttpMethod,
  id: number,
  body: Record<string, unknown>,
): Expense {
  const previous = store.expenses.find((e) => e.id === id);
  if (previous?.canceledAt)
    throw new ApiError(409, `Gasto #${id} já cancelado: esperado gasto ativo`);
  const {
    invoiceCode,
    invoicePage: _ip,
    outsidePositions,
    items: rawItems,
    invoiceStock,
    ...fields
  } = body;
  const items = resolveFakeItems(
    store,
    rawItems as ExpenseItemInput[] | undefined,
    previous,
  );
  const stockChoices = invoiceStock as InvoiceStockChoice[] | undefined;
  const priceReview =
    items && items.length > 0
      ? items.some((i) => i.amount === null || i.amount === undefined)
      : false;
  const expense: Expense = {
    id: method === 'PUT' ? id : store.takeId(),
    description: null,
    canceledAt: null,
    canceledById: null,
    ...fields,
    ...(items ? { items, priceReview } : {}),
    invoice: fakeSavedInvoice(
      store,
      invoiceCode,
      previous,
      outsidePositions as number[] | undefined,
      Boolean(stockChoices && stockChoices.length > 0),
    ),
  } as Expense;
  store.expenses = savedInto(store.expenses, expense, method);
  if (method === 'POST') {
    recordEvent(store, expense.id, {
      details: { kind: 'CREATED', expense: snapshotOf(expense) },
    });
  } else if (previous) {
    recordEvent(store, expense.id, {
      details: {
        kind: 'EDITED',
        before: snapshotOf(previous),
        after: snapshotOf(expense),
      },
    });
  }
  return expense;
}
