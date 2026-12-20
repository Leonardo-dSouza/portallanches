import type { ItemDiscount } from '../api/invoice-types';
import { centsToMoney, moneyToCents, toApiMoney } from '../api/money';
import {
  formatQuantity,
  multiplyQuantities,
  toApiQuantity,
} from '../api/quantity';
import type {
  Expense,
  ExpenseItemInput,
  ExpenseType,
  InvoiceStockChoice,
  Supply,
} from '../api/types';
import type { StockConfirmEntry } from './ExpenseStockConfirm';
import { toNeighborhoodKey } from './neighborhood-key';
import { typedMoney } from './order-form-values';

/** Campos do formulário de gasto como o caixa os digita. */
export interface ExpenseFormValues {
  typeName: string;
  amount: string;
  description: string;
}

/** Linha digitada ou carregada na seção "Itens (opcional)" de um gasto sem nota. */
export interface ExpenseItemDraft {
  supplyId: number | null;
  supplyQuery: string;
  typedAmount: string;
  packageName: string;
  expiresOn: string;
  enterStock: boolean;
  amount: string;
  /** True para item que já entrou no estoque quando o gasto foi salvo antes (só leitura). */
  lockedStock: boolean;
}

/** Tipo existente (`expenseTypeId`) ou tipo novo a cadastrar (`newTypeName`); nunca os dois. */
export interface ExpenseRequest {
  expenseTypeId: number | null;
  newTypeName: string | null;
  amount: string;
  description?: string;
  /** Nota fiscal: texto = ler e prender; null = tirar; ausente = manter. */
  invoiceCode?: string | null;
  /** HTML salvo da nota, junto de `invoiceCode`. */
  invoicePage?: string;
  /** Itens da nota fora da lanchonete: lista = trocar; ausente = manter. */
  outsidePositions?: number[];
  /** Descontos digitados dos itens da nota (2026-12-19): lista = trocar todos; ausente = manter. */
  itemDiscounts?: ItemDiscount[];
  /** Itens digitados num gasto sem nota. */
  items?: ExpenseItemInput[];
  /** Itens da nota marcados para entrar no estoque ao salvar. */
  invoiceStock?: InvoiceStockChoice[];
}

export type BuildExpenseResult =
  { ok: true; request: ExpenseRequest } | { ok: false; error: string };

export const EMPTY_EXPENSE_FORM: ExpenseFormValues = {
  typeName: '',
  amount: '',
  description: '',
};

const fail = (error: string): BuildExpenseResult => ({ ok: false, error });

export function findExpenseType(types: ExpenseType[], typed: string) {
  const key = toNeighborhoodKey(typed);
  return types.find((type) => type.nameKey === key);
}

/** Procura um insumo ativo pelo nome digitado (sem acento e sem maiúsculas). */
export function findActiveSupply(
  supplies: readonly Supply[],
  typed: string,
): Supply | undefined {
  const key = toNeighborhoodKey(typed);
  if (!key) return undefined;
  return supplies.find((s) => s.active && toNeighborhoodKey(s.name) === key);
}

/** Preenche o formulário com um gasto existente, para edição. */
export function expenseFormValuesOf(
  expense: Expense,
  types: ExpenseType[],
): ExpenseFormValues {
  const type = types.find((t) => t.id === expense.expenseTypeId);
  return {
    typeName: type?.name ?? '',
    amount: typedMoney(expense.amount),
    description: expense.description ?? '',
  };
}

/** Linha em branco na seção de itens do gasto. */
export function emptyExpenseItemDraft(
  defaultEnterStock: boolean,
): ExpenseItemDraft {
  return {
    supplyId: null,
    supplyQuery: '',
    typedAmount: '',
    packageName: '',
    expiresOn: '',
    enterStock: defaultEnterStock,
    amount: '',
    lockedStock: false,
  };
}

/** Converte os itens já salvos do gasto para o estado editável do formulário, na mesma ordem. */
export function expenseItemDraftsOf(
  expense: Expense | null,
): ExpenseItemDraft[] {
  if (!expense?.items) return [];
  return expense.items.map((item) => ({
    supplyId: item.supplyId,
    supplyQuery: item.supplyName,
    typedAmount: formatQuantity(item.typedAmount),
    packageName: item.packageName ?? '',
    expiresOn: item.expiresOn ?? '',
    enterStock: item.enterStock,
    amount: item.amount ? typedMoney(item.amount) : '',
    lockedStock: item.enterStock,
  }));
}

/**
 * Valida o formulário de gasto. Nome desconhecido vira `newTypeName`
 * (o fornecedor/conta é criado na hora, como o bairro no pedido).
 *
 * @example buildExpenseRequest({ typeName: 'Gás', amount: '120', description: '' }, types)
 */
export function buildExpenseRequest(
  values: ExpenseFormValues,
  types: ExpenseType[],
): BuildExpenseResult {
  const typeName = values.typeName.trim();
  if (!typeName) return fail('Informe o fornecedor ou conta');
  const amount = toApiMoney(values.amount);
  if (amount === null)
    return fail(
      `Valor inválido "${values.amount}": digite só números, com vírgula para os centavos (ex.: 120,00)`,
    );
  const type = findExpenseType(types, typeName);
  if (type && !type.active)
    return fail(`Fornecedor ou conta "${type.name}" está inativo`);
  const description = values.description.trim();
  const request: ExpenseRequest = {
    expenseTypeId: type?.id ?? null,
    newTypeName: type ? null : typeName,
    amount,
    ...(description ? { description } : {}),
  };
  return { ok: true, request };
}

const isBlankDraft = (row: ExpenseItemDraft): boolean =>
  !row.lockedStock &&
  !row.supplyQuery.trim() &&
  !row.typedAmount.trim() &&
  !row.expiresOn &&
  !row.amount.trim();

function resolveSupplyForRow(
  row: ExpenseItemDraft,
  supplies: readonly Supply[],
): Supply | undefined {
  if (row.supplyId !== null) {
    const byId = supplies.find((s) => s.id === row.supplyId);
    if (byId) return byId;
  }
  return findActiveSupply(supplies, row.supplyQuery);
}

function convertedQuantity(
  typedApiQty: string,
  packageName: string | null,
  supply: Supply,
): string {
  if (!packageName) return typedApiQty;
  const pack = supply.packages.find((p) => p.name === packageName);
  if (!pack) return typedApiQty;
  return multiplyQuantities(typedApiQty, pack.quantity) ?? typedApiQty;
}

function parseRowAmount(
  row: ExpenseItemDraft,
  supplyName: string,
  isAdmin: boolean,
  isEditing: boolean,
): { ok: true; amount?: string | null } | { ok: false; error: string } {
  if (!isAdmin || !isEditing) return { ok: true };
  if (!row.amount.trim()) return { ok: true, amount: null };
  const parsed = toApiMoney(row.amount);
  if (parsed === null)
    return {
      ok: false,
      error: `Valor inválido "${row.amount}" para "${supplyName}"`,
    };
  return { ok: true, amount: parsed };
}

export type BuildExpenseItemsResult =
  | { ok: true; items: ExpenseItemInput[]; confirmEntries: StockConfirmEntry[] }
  | { ok: false; error: string };

type BuiltRow =
  | { ok: true; item: ExpenseItemInput; confirm: StockConfirmEntry | null }
  | { ok: false; error: string };

type CheckedRow =
  { ok: true; supply: Supply; qty: string } | { ok: false; error: string };

/** Insumo ativo da lista e quantidade maior que zero, ou o erro da linha. */
function checkRowBasics(
  row: ExpenseItemDraft,
  index: number,
  supplies: readonly Supply[],
): CheckedRow {
  const supply = resolveSupplyForRow(row, supplies);
  if (!supply)
    return {
      ok: false,
      error: `Item ${index + 1}: escolha um insumo ativo da lista`,
    };
  const qty = toApiQuantity(row.typedAmount);
  if (qty === null || !/[1-9]/.test(qty))
    return {
      ok: false,
      error: `Quantidade inválida "${row.typedAmount}" para "${supply.name}"`,
    };
  return { ok: true, supply, qty };
}

/** Validade e entrada no estoque só valem para insumo que controla estoque. */
function expenseItemOf(
  row: ExpenseItemDraft,
  supply: Supply,
  qty: string,
  amount: string | null | undefined,
): ExpenseItemInput {
  return {
    supplyId: supply.id,
    typedAmount: qty,
    packageName: row.packageName || null,
    expiresOn: supply.deductOnSale && row.expiresOn ? row.expiresOn : null,
    enterStock: supply.deductOnSale ? row.enterStock : false,
    ...(amount !== undefined ? { amount } : {}),
  };
}

/** A linha nova que entra no estoque vai para a confirmação; a que já entrou (travada) não. */
function stockConfirmOf(
  row: ExpenseItemDraft,
  item: ExpenseItemInput,
  supply: Supply,
): StockConfirmEntry | null {
  if (!item.enterStock || row.lockedStock) return null;
  const unitQty = convertedQuantity(item.typedAmount, item.packageName, supply);
  return { label: `${formatQuantity(unitQty)} ${supply.name}` };
}

/** Uma linha digitada virando item do gasto (e a entrada da confirmação, se entra no estoque). */
function buildExpenseItem(
  row: ExpenseItemDraft,
  index: number,
  supplies: readonly Supply[],
  roles: { isAdmin: boolean; isEditing: boolean },
): BuiltRow {
  const checked = checkRowBasics(row, index, supplies);
  if (!checked.ok) return checked;
  const { supply, qty } = checked;
  const parsedAmount = parseRowAmount(
    row,
    supply.name,
    roles.isAdmin,
    roles.isEditing,
  );
  if (!parsedAmount.ok) return parsedAmount;
  const item = expenseItemOf(row, supply, qty, parsedAmount.amount);
  return { ok: true, item, confirm: stockConfirmOf(row, item, supply) };
}

/**
 * Valida e converte os itens digitados do gasto na ordem em que estão, e lista os itens novos
 * que vão entrar no estoque para a confirmação rápida.
 *
 * @example buildExpenseItems(rows, supplies, false, false)
 */
export function buildExpenseItems(
  drafts: readonly ExpenseItemDraft[],
  supplies: readonly Supply[],
  isAdmin: boolean,
  isEditing: boolean,
): BuildExpenseItemsResult {
  const items: ExpenseItemInput[] = [];
  const confirmEntries: StockConfirmEntry[] = [];
  const rows = drafts.filter((d) => !isBlankDraft(d));
  for (const [index, row] of rows.entries()) {
    const built = buildExpenseItem(row, index, supplies, {
      isAdmin,
      isEditing,
    });
    if (!built.ok) return built;
    items.push(built.item);
    if (built.confirm) confirmEntries.push(built.confirm);
  }
  return { ok: true, items, confirmEntries };
}

/**
 * O Valor digitado mais (ou menos) os centavos dados: marcar um item da nota como de fora tira
 * o total dele; desmarcar devolve (2026-10-25). Valor ilegível ou que ficaria zerado não muda.
 *
 * @example shiftedAmount('447,26', -1467) // '432,59'
 */
export function shiftedAmount(typed: string, deltaCents: number): string {
  const apiValue = toApiMoney(typed);
  if (apiValue === null) return typed;
  const cents = moneyToCents(apiValue) + deltaCents;
  return cents > 0 ? typedMoney(centsToMoney(cents)) : typed;
}
