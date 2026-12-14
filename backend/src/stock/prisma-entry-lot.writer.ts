import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { createEntryLot } from './prisma-stock.repository.js';
import type { EntryLotWriter, NewLot } from './stock.api.js';

/**
 * A porta `ENTRY_LOT_WRITER` (Bloco 6, 2026-12-14): o gasto lança o lote na transação dele sem
 * importar o adaptador do estoque.
 *
 * @example await writer.createEntry(tx, { supplyId: 4, quantity: '10', expiresOn: null, createdById: 1, unitCost: '2.50' });
 */
@Injectable()
export class PrismaEntryLotWriter implements EntryLotWriter {
  async createEntry(tx: Prisma.TransactionClient, lot: NewLot): Promise<void> {
    await createEntryLot(tx, lot);
  }
}
