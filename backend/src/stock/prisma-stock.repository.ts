import { Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaClient } from '../generated/prisma/client.js';
import { fromMilli, toMilli } from '../common/quantity.js';
import { DATABASE_CLIENT } from '../prisma/prisma.service.js';
import { toBalance } from './prisma-lot-balance.js';
import { settleOversalesWithEntry } from './prisma-oversale-settlement.js';
import { findSupplyMovementsSource } from './prisma-supply-movements.js';
import type { StockCountItemInput } from './stock-input.js';
import type {
  CountPlanner,
  LotRecord,
  StockRepository,
  SupplyMovementsSource,
} from './stock-repository.js';
import type { NewLot } from './stock.api.js';
import type { SupplySnapshot } from './stock-status.js';
import { signedMilliOf, signedQuantityFromMilli } from './supply-movements.js';

type Tx = Prisma.TransactionClient;

const SNAPSHOT_SELECT = {
  id: true,
  name: true,
  countUnit: true,
  minStock: true,
  sectionId: true,
  lots: {
    where: { remaining: { gt: 0 } },
    select: { id: true, remaining: true, expiresOn: true },
  },
  movements: {
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 1,
    select: { kind: true, quantity: true, createdAt: true },
  },
  oversales: { select: { quantity: true } },
} as const satisfies Prisma.SupplySelect;

type SnapshotRow = Prisma.SupplyGetPayload<{ select: typeof SNAPSHOT_SELECT }>;

const toDbDate = (key: string | null) =>
  key === null ? null : new Date(`${key}T00:00:00Z`);

function toSnapshot(row: SnapshotRow): SupplySnapshot {
  const lastMove = row.movements.at(0);
  return {
    supplyId: row.id,
    name: row.name,
    sectionId: row.sectionId,
    countUnit: row.countUnit,
    minStock: row.minStock?.toString() ?? null,
    lots: row.lots.map(toBalance),
    lastMovement: lastMove
      ? {
          kind: lastMove.kind,
          quantity: signedQuantityFromMilli(
            signedMilliOf(lastMove.quantity.toString()),
          ),
          at: lastMove.createdAt.toISOString(),
        }
      : null,
    oversoldMilli: row.oversales.reduce(
      (sum, o) => sum + toMilli(o.quantity.toString()),
      0,
    ),
  };
}

@Injectable()
export class PrismaStockRepository implements StockRepository {
  constructor(@Inject(DATABASE_CLIENT) private readonly prisma: PrismaClient) {}

  async listSnapshots(): Promise<SupplySnapshot[]> {
    const rows = await this.prisma.supply.findMany({
      where: { active: true, deductOnSale: true },
      orderBy: { name: 'asc' },
      select: SNAPSHOT_SELECT,
    });
    return rows.map(toSnapshot);
  }

  async activeSupplyIds(ids: number[]): Promise<number[]> {
    const rows = await this.prisma.supply.findMany({
      where: { id: { in: ids }, active: true },
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }

  async saveCounts(
    userId: number,
    items: StockCountItemInput[],
    planner: CountPlanner,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      for (const item of items) await saveCount(tx, userId, item, planner);
    });
  }

  findSupplyMovements(supplyId: number): Promise<SupplyMovementsSource | null> {
    return findSupplyMovementsSource(this.prisma, supplyId);
  }
}

/**
 * Entrada: lote novo com o valor pago guardado nele. O custo do insumo não muda mais aqui
 * (decisão de 2026-11-13): o custo base vem da área Custos (preço da planilha, sem desconto) e
 * o valor pago fica no lote, como histórico de preço do insumo.
 */
export async function createEntryLot(tx: Tx, lot: NewLot): Promise<LotRecord> {
  const record = await createLot(tx, lot, 'ENTRY');
  await settleOversalesWithEntry(tx, {
    lotId: record.id,
    supplyId: lot.supplyId,
    quantityMilli: toMilli(lot.quantity),
    userId: lot.createdById,
  });
  return record;
}

/** Lote novo (entrada ou sobra da contagem) com o movimento que o originou. */
async function createLot(
  tx: Tx,
  lot: NewLot,
  kind: 'ENTRY' | 'COUNT',
): Promise<LotRecord> {
  const { supplyId, quantity, createdById } = lot;
  const row = await tx.stockLot.create({
    data: {
      supplyId,
      quantity,
      remaining: quantity,
      expiresOn: toDbDate(lot.expiresOn),
      unitCost: lot.unitCost,
      invoiceItemId: lot.invoiceItemId ?? null,
      expenseItemId: lot.expenseItemId ?? null,
      createdById,
      movements: { create: { supplyId, kind, quantity, createdById } },
    },
  });
  return { ...lot, id: row.id };
}

async function saveCount(
  tx: Tx,
  userId: number,
  item: StockCountItemInput,
  planner: CountPlanner,
): Promise<void> {
  const { supplyId, status, quantity } = item;
  await tx.stockCount.create({
    data: { supplyId, status, quantity, createdById: userId },
  });
  if (quantity === null) return;
  // A contagem mostra o real: a venda além do saldo que estava pendente deixa de valer.
  await tx.stockOversale.deleteMany({ where: { supplyId } });
  const lots = await tx.stockLot.findMany({
    where: { supplyId, remaining: { gt: 0 } },
  });
  const plan = planner(lots.map(toBalance), toMilli(quantity));
  for (const take of plan.takes) await takeFromLot(tx, userId, supplyId, take);
  if (plan.surplusMilli === 0) return;
  await createSurplusLot(tx, userId, supplyId, plan.surplusMilli);
}

/** A contagem achou mais do que os lotes: a sobra entra num lote de contagem, sem custo. */
async function createSurplusLot(
  tx: Tx,
  userId: number,
  supplyId: number,
  surplusMilli: number,
): Promise<void> {
  const lot = {
    supplyId,
    quantity: fromMilli(surplusMilli),
    expiresOn: null,
    createdById: userId,
    unitCost: null,
  };
  await createLot(tx, lot, 'COUNT');
}

async function takeFromLot(
  tx: Tx,
  userId: number,
  supplyId: number,
  take: { lotId: number; milli: number },
): Promise<void> {
  const quantity = fromMilli(take.milli);
  await tx.stockLot.update({
    where: { id: take.lotId },
    data: { remaining: { decrement: quantity } },
  });
  await tx.stockMovement.create({
    data: {
      supplyId,
      lotId: take.lotId,
      kind: 'COUNT',
      quantity: `-${quantity}`,
      createdById: userId,
    },
  });
}
