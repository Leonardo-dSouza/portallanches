import { fromMilli, toMilli } from '../api/quantity';
import type { SaleMenuItem, StockOutItem } from '../api/types';
import type { DraftLine } from './order-lines';

/**
 * Soma quantas unidades de `productId` estão nas linhas da comanda.
 *
 * @example unitsOfProduct(lines, 6) // 2
 */
export function unitsOfProduct(
  lines: readonly DraftLine[],
  productId: number,
): number {
  return lines.reduce(
    (sum, line) => (line.productId === productId ? sum + line.quantity : sum),
    0,
  );
}

/**
 * Insumos que não cobrem o item ao entrar no pedido; vazio = pode lançar.
 * `alreadyInOrder` = unidades do mesmo item já no pedido (linhas novas);
 * `savedInOrder` = unidades do mesmo item que o pedido salvo já tinha baixado (edição).
 *
 * @example stockShortfallOnAdd(coca2L, 1, 0, 0) // [{ supplyId: 176, supplyName: 'Coca Cola 2l', available: '0', needed: '1' }]
 */
export function stockShortfallOnAdd(
  item: SaleMenuItem,
  adding: number,
  alreadyInOrder: number,
  savedInOrder: number,
): StockOutItem[] {
  const netUnits = adding + alreadyInOrder - savedInOrder;
  if (netUnits <= 0 || item.stockSupplies.length === 0) return [];
  const units = BigInt(netUnits);
  const shortfalls: StockOutItem[] = [];
  for (const supply of item.stockSupplies) {
    const neededMilli = toMilli(supply.perUnit) * units;
    const availableMilli = toMilli(supply.available);
    if (neededMilli > availableMilli) {
      shortfalls.push({
        supplyId: supply.supplyId,
        supplyName: supply.supplyName,
        available: fromMilli(availableMilli),
        needed: fromMilli(neededMilli),
      });
    }
  }
  return shortfalls;
}
