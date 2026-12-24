// O que os dois layouts do Caixa calculam igual (saiu do CashDayScreen em 2026-12-23).
import { isCanceled } from './order-filters';
import type { CashDay } from './use-cash-day';
import type { DrawerOpening } from './use-drawer-opening';

/**
 * Quantos há em cada aba.
 *
 * @example tabCountsOf(day).expenses // 3
 */
export function tabCountsOf(day: CashDay) {
  return {
    // O cancelado não conta na aba (2026-10-15); fica no filtro Cancelados.
    orders: day.orders.filter((order) => !isCanceled(order)).length,
    expenses: day.expenses.length,
    staff: day.staffConsumptions.length,
    fiado: day.fiadoDebtors.length,
  };
}

/**
 * A tecla "Abrir gaveta" do topo só aparece enquanto falta a abertura e a janela está fechada.
 *
 * @example <CashHeader onOpenDrawer={openDrawerAction(opening)} … />
 */
export function openDrawerAction(opening: DrawerOpening) {
  return opening.needsOpening && !opening.showDialog ? opening.ask : undefined;
}
