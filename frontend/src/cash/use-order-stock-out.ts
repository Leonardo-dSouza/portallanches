import { useState, type RefObject } from 'react';
import { ApiError } from '../api/api-client';
import type { CashApi } from '../api/cash-api';
import { errorMessage } from '../api/error-message';
import type { OrderType, StockOutItem } from '../api/types';
import { menuForType } from './menu-price-list';
import type { MenuItem } from './menu-lookup';
import type { DraftLine } from './order-lines';
import { stockShortfallOnAdd, unitsOfProduct } from './stock-precheck';
import type { StockOutMode } from './StockOutDialog';
import type { OrderItemsState, PendingStockAdd } from './use-order-items';

type StockOutInternal =
  | { mode: 'add'; items: StockOutItem[]; pending: PendingStockAdd }
  | { mode: 'save'; items: StockOutItem[]; retry: () => Promise<void> };

export interface OrderStockOutState {
  items: StockOutItem[];
  mode: StockOutMode;
  retrySave(): Promise<void>;
  dismiss(): void;
}

interface UseOrderStockOutArgs {
  cash: CashApi;
  onReloadMenu?: () => Promise<MenuItem[] | null>;
  orderType: OrderType;
  savedLines: DraftLine[];
  itemsRef: RefObject<OrderItemsState | null>;
  focusEntry: RefObject<HTMLInputElement | null>;
  onError(message: string): void;
}

/** Extrai a lista de insumos do 409 `STOCK_OUT` ou null para qualquer outro erro. */
export function stockOutItemsOf(failure: unknown): StockOutItem[] | null {
  if (!(failure instanceof ApiError)) return null;
  if (failure.status !== 409 || failure.code !== 'STOCK_OUT') return null;
  const items = (failure.details as { items?: unknown } | undefined)?.items;
  return Array.isArray(items) && items.length > 0
    ? (items as StockOutItem[])
    : null;
}

function pendingQuantity(pending: PendingStockAdd): number {
  if (pending.kind === 'pick') return pending.quantity;
  if (pending.kind === 'delta') return pending.delta;
  return pending.line.quantity;
}

type AddStockOut = Extract<StockOutInternal, { mode: 'add' }>;
type SaveStockOut = Extract<StockOutInternal, { mode: 'save' }>;

/** O item pendente com o cardápio recarregado e o que ainda falta para lançá-lo. */
async function recheckPendingAdd(
  args: UseOrderStockOutArgs,
  pending: PendingStockAdd,
): Promise<{ items: StockOutItem[]; pending: PendingStockAdd }> {
  const rawMenu = (await args.onReloadMenu?.()) ?? (await args.cash.listMenu());
  const freshMenu = menuForType(rawMenu, args.orderType);
  const item = freshMenu.find((m) => m.id === pending.item.id) ?? pending.item;
  const lines = args.itemsRef.current?.lines ?? [];
  const items = stockShortfallOnAdd(
    item,
    pendingQuantity(pending),
    unitsOfProduct(lines, item.id),
    unitsOfProduct(args.savedLines, item.id),
  );
  return { items, pending: { ...pending, item } };
}

/** Salva de novo: outro 409 de estoque mantém o diálogo; qualquer outro erro o fecha e avisa. */
async function retrySave(
  current: SaveStockOut,
  close: () => void,
  onError: (message: string) => void,
): Promise<void> {
  try {
    await current.retry();
  } catch (failure) {
    if (stockOutItemsOf(failure)) return;
    close();
    onError(errorMessage(failure));
  }
}

function stockOutView(
  state: StockOutInternal,
  continueAdd: (current: AddStockOut) => Promise<void>,
  args: UseOrderStockOutArgs,
  close: () => void,
): OrderStockOutState {
  return {
    items: state.items,
    mode: state.mode,
    retrySave: () =>
      state.mode === 'add'
        ? continueAdd(state)
        : retrySave(state, close, args.onError),
    dismiss: () => {
      if (state.mode === 'add') args.itemsRef.current?.clearInput();
      close();
    },
  };
}

export interface OrderStockOut {
  stockOut: OrderStockOutState | null;
  openAdd(items: StockOutItem[], pending: PendingStockAdd): void;
  openSave(items: StockOutItem[], retry: () => Promise<void>): void;
  clear(): void;
}

/**
 * Estado do diálogo "Sem estoque no sistema" na comanda, nos dois modos: ao lançar um item
 * (`mode="add"`) e ao salvar um pedido ao vivo com 409 `STOCK_OUT` (`mode="save"`).
 *
 * @example const stockOut = useOrderStockOut({ cash, onReloadMenu, orderType, savedLines, itemsRef, focusEntry, onError });
 */
export function useOrderStockOut(args: UseOrderStockOutArgs): OrderStockOut {
  const [state, setState] = useState<StockOutInternal | null>(null);
  const close = () => setState(null);
  const continueAdd = async (current: AddStockOut) => {
    const recheck = await recheckPendingAdd(args, current.pending);
    if (recheck.items.length > 0) return setState({ mode: 'add', ...recheck });
    close();
    args.itemsRef.current?.confirmPendingAdd(recheck.pending);
    args.focusEntry.current?.focus();
  };
  return {
    stockOut: state && stockOutView(state, continueAdd, args, close),
    openAdd: (items, pending) => setState({ mode: 'add', items, pending }),
    openSave: (items, retry) => setState({ mode: 'save', items, retry }),
    clear: close,
  };
}
