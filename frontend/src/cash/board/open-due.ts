import { centsToMoney, moneyToCents } from '../../api/money';
import type { FiadoDueOrder } from '../../api/fiado-types';
import type { Order } from '../../api/types';
import {
  openAccountsSummary,
  type OpenAccountsSummary,
} from '../open-accounts';

/**
 * O "A pagar" do layout novo, um número só em toda a tela: contas do balcão em aberto mais o que
 * falta dos fiados de outras noites a cobrar hoje (2026-12-28: o topo dizia 2 e o filtro, 3).
 *
 * @example openDueSummary(day.orders, day.fiadoDue) // { count: 3, total: '99.30' }
 */
export function openDueSummary(
  orders: Order[],
  fiadoDue: FiadoDueOrder[],
): OpenAccountsSummary {
  const accounts = openAccountsSummary(orders);
  const cents = fiadoDue.reduce(
    (sum, due) => sum + moneyToCents(due.remaining),
    moneyToCents(accounts.total),
  );
  return {
    count: accounts.count + fiadoDue.length,
    total: centsToMoney(cents),
  };
}
