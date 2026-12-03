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

/**
 * Estado do diálogo "Sem estoque no sistema" na comanda, nos dois modos: ao lançar um item
 * (`mode="add"`) e ao salvar um pedido ao vivo com 409 `STOCK_OUT` (`mode="save"`).
 *
 * @example const stockOut = useOrderStockOut({ cash, onReloadMenu, orderType, savedLines, itemsRef, focusEntry, onError });
 */
export function useOrderStockOut(args: UseOrderStockOutArgs) {
  const [state, setState] = useState<StockOutInternal | null>(null);

  const continueAdd = async (
    current: Extract<StockOutInternal, { mode: 'add' }>,
  ) => {
    const rawMenu =
      (await args.onReloadMenu?.()) ?? (await args.cash.listMenu());
    const freshMenu = menuForType(rawMenu, args.orderType);
    const { pending } = current;
    const freshItem =
      freshMenu.find((m) => m.id === pending.item.id) ?? pending.item;
    const lines = args.itemsRef.current?.lines ?? [];
    const remaining = stockShortfallOnAdd(
      freshItem,
      pendingQuantity(pending),
      unitsOfProduct(lines, freshItem.id),
      unitsOfProduct(args.savedLines, freshItem.id),
    );
    if (remaining.length > 0) {
      setState({
        mode: 'add',
        items: remaining,
        pending: { ...pending, item: freshItem },
      });
      return;
    }
    setState(null);
    args.itemsRef.current?.confirmPendingAdd({ ...pending, item: freshItem });
    args.focusEntry.current?.focus();
  };

  const retrySave = async (
    current: Extract<StockOutInternal, { mode: 'save' }>,
  ) => {
    try {
      await current.retry();
    } catch (failure) {
      if (!stockOutItemsOf(failure)) {
        setState(null);
        args.onError(errorMessage(failure));
      }
    }
  };

  const stockOut: OrderStockOutState | null = state
    ? {
        items: state.items,
        mode: state.mode,
        retrySave: () =>
          state.mode === 'add' ? continueAdd(state) : retrySave(state),
        dismiss: () => {
          if (state.mode === 'add') args.itemsRef.current?.clearInput();
          setState(null);
        },
      }
    : null;

  return {
    stockOut,
    openAdd: (items: StockOutItem[], pending: PendingStockAdd) =>
      setState({ mode: 'add', items, pending }),
    openSave: (items: StockOutItem[], retry: () => Promise<void>) =>
      setState({ mode: 'save', items, retry }),
    clear: () => setState(null),
  };
}
