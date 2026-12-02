import type { Prisma } from '../generated/prisma/client.js';
import type { SaleNeed } from './stock-needs.js';

export const ORDER_STOCK = Symbol('ORDER_STOCK');

/** De quem é a baixa: um pedido ou um consumo interno (2026-10-23). */
export type SaleOwner = { orderId: number } | { staffConsumptionId: number };

/** Pedido ao vivo trava sem saldo (`block`); consumo interno segue gravando pendência (`allow`). */
export type SalePolicy = 'block' | 'allow';

/**
 * Baixa de um pedido (ou de um consumo interno) no estoque, gravada na mesma transação dele. O
 * módulo de estoque implementa (`stock/prisma-sale-stock.ts`); só os repositórios Prisma chamam.
 */
export interface OrderStockWriter {
  /**
   * Devolve o que o dono tinha baixado e baixa `needs` (vazio = só devolve). Com `policy = 'block'`
   * lança 409 `STOCK_OUT` se faltar saldo; com `'allow'` devolve o que o saldo não cobriu.
   */
  syncSale(
    tx: Prisma.TransactionClient,
    owner: SaleOwner,
    userId: number,
    needs: SaleNeed[],
    policy: SalePolicy,
  ): Promise<SaleShortfall[]>;
}

/** Insumo vendido além do saldo do sistema (fica "Conferir" na Situação). */
export interface SaleShortfall {
  supplyId: number;
  supplyName: string;
  /** Quanto faltou, na unidade de contagem ('1'). */
  missing: string;
}
