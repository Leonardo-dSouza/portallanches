// Contrato público do estoque (Bloco 6 da refatoração, 2026-12-14): o que outro módulo pode usar daqui.
// A entrada de lote que os gastos gravam passa pela porta abaixo, na transação do gasto; o StockModule a
// liga ao adaptador Prisma. (A baixa da venda é a porta ORDER_STOCK, que os pedidos definem.)
import type { Prisma } from '../generated/prisma/client.js';

export interface NewLot {
  supplyId: number;
  /** Já convertida para a unidade de contagem. */
  quantity: string;
  expiresOn: string | null;
  createdById: number;
  /** R$ por unidade de contagem pago nesta entrada; fica no lote (o custo do insumo vem da área Custos). */
  unitCost: string | null;
  /** Item da nota fiscal de compra que deu origem a este lote (opcional). */
  invoiceItemId?: number | null;
  /** Item do gasto sem nota que deu origem a este lote (opcional). */
  expenseItemId?: number | null;
}

export const ENTRY_LOT_WRITER = Symbol('ENTRY_LOT_WRITER');

/** Entrada no estoque (lote novo com o valor pago), gravada na transação de quem comprou. */
export interface EntryLotWriter {
  createEntry(tx: Prisma.TransactionClient, lot: NewLot): Promise<void>;
}

export const STOCK_BALANCE = Symbol('STOCK_BALANCE');

/** Saldo no sistema dos insumos controlados e ativos, para mostrar o antes e o depois de uma compra. */
export interface StockBalanceReader {
  list(): Promise<{ supplyId: number; quantity: string; countUnit: string }[]>;
}
