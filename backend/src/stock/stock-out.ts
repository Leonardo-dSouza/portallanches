import { ConflictException } from '@nestjs/common';

export const STOCK_OUT = 'STOCK_OUT';

/** Insumo sem saldo suficiente ao fechar um pedido ao vivo. */
export interface StockOutItem {
  supplyId: number;
  supplyName: string;
  available: string;
  needed: string;
}

const formatItem = (item: StockOutItem): string =>
  `${item.supplyName} (tem ${item.available}, pedido pede ${item.needed})`;

/**
 * Erro 409 devolvido quando um pedido ao vivo pede insumo controlado sem saldo no sistema.
 *
 * @example throw stockOutError([{ supplyId: 176, supplyName: 'Coca-Cola Zero 600ml', available: '0', needed: '1' }])
 */
export function stockOutError(items: StockOutItem[]): ConflictException {
  const details = items.map(formatItem).join('; ');
  return new ConflictException({
    code: STOCK_OUT,
    message: `Sem estoque no sistema: ${details}. Tire o item ou corrija o saldo.`,
    items,
  });
}
