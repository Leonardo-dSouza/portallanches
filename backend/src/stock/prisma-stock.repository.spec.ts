import { describe, expect, it } from 'vitest';
import { Prisma, type PrismaClient } from '../generated/prisma/client.js';
import {
  createEntryLot,
  PrismaStockRepository,
} from './prisma-stock.repository.js';
import { PrismaEntryLotWriter } from './prisma-entry-lot.writer.js';

interface MockSupplyRow {
  id: number;
  name: string;
  countUnit: string;
  minStock: unknown;
  sectionId: number | null;
  lots: { id: number; remaining: unknown; expiresOn: Date | null }[];
  movements: {
    kind: 'ENTRY' | 'COUNT' | 'REVERSAL' | 'SALE' | 'SALE_RETURN';
    quantity: Prisma.Decimal;
    createdAt: Date;
  }[];
  oversales: { quantity: unknown }[];
}

/** Fake nomeado do Prisma para testar consultas do estoque sem tocar no banco. */
class FakePrismaForStock {
  lastFindManyArgs: unknown = null;
  rows: MockSupplyRow[] = [];

  readonly supply = {
    findMany: async (args: unknown) => {
      this.lastFindManyArgs = args;
      return this.rows;
    },
  };
}

const buildRow = (overrides: Partial<MockSupplyRow>): MockSupplyRow => ({
  id: 1,
  name: 'Coca Cola 2L',
  countUnit: 'un',
  minStock: null,
  sectionId: null,
  lots: [],
  movements: [],
  oversales: [],
  ...overrides,
});

describe('PrismaStockRepository.listSnapshots', () => {
  it('consulta só insumos ativos com deductOnSale = true e o último movimento de qualquer tipo', async () => {
    const fake = new FakePrismaForStock();
    const repo = new PrismaStockRepository(fake as unknown as PrismaClient);

    await repo.listSnapshots();

    expect(fake.lastFindManyArgs).toMatchObject({
      where: { active: true, deductOnSale: true },
      orderBy: { name: 'asc' },
      select: {
        movements: {
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 1,
          select: { kind: true, quantity: true, createdAt: true },
        },
      },
    });
  });

  it('mapeia lastMovement de qualquer tipo e devolve null sem movimentos', async () => {
    const fake = new FakePrismaForStock();
    fake.rows = [
      buildRow({
        id: 1,
        name: 'Coca Cola 2L',
        movements: [
          {
            kind: 'SALE',
            quantity: new Prisma.Decimal('-1.000'),
            createdAt: new Date('2026-12-02T22:10:00.000Z'),
          },
        ],
      }),
      buildRow({ id: 2, name: 'Pão de Hambúrguer', movements: [] }),
    ];
    const repo = new PrismaStockRepository(fake as unknown as PrismaClient);

    const snapshots = await repo.listSnapshots();

    expect(snapshots.map((s) => s.lastMovement)).toEqual([
      {
        kind: 'SALE',
        quantity: '-1',
        at: '2026-12-02T22:10:00.000Z',
      },
      null,
    ]);
  });
});

/** Transação falsa da entrada: grava os lotes criados e qualquer mudança no insumo. */
class FakePrismaForEntry {
  createdLots: unknown[] = [];
  supplyUpdates: unknown[] = [];

  readonly stockLot = {
    create: async (args: { data: unknown }) => {
      this.createdLots.push(args.data);
      return { id: this.createdLots.length };
    },
  };
  readonly stockOversale = { findMany: async () => [] };
  readonly supply = {
    update: async (args: unknown) => {
      this.supplyUpdates.push(args);
      return {};
    },
  };

  $transaction<T>(work: (tx: this) => Promise<T>): Promise<T> {
    return work(this);
  }
}

describe('createEntryLot (2026-11-13, área Custos)', () => {
  it('entrada com valor pago guarda o custo no lote e não muda o custo base do insumo', async () => {
    const fake = new FakePrismaForEntry();

    await createEntryLot(fake as unknown as Prisma.TransactionClient, {
      supplyId: 24,
      quantity: '36',
      expiresOn: null,
      createdById: 4,
      unitCost: '1.2444',
    });

    expect(fake.createdLots).toMatchObject([{ unitCost: '1.2444' }]);
    expect(fake.supplyUpdates).toEqual([]);
  });
});

describe('PrismaEntryLotWriter (Bloco 6, 2026-12-14)', () => {
  it('lança o lote do gasto na transação recebida, ligado ao item', async () => {
    const fake = new FakePrismaForEntry();

    await new PrismaEntryLotWriter().createEntry(
      fake as unknown as Prisma.TransactionClient,
      {
        supplyId: 24,
        quantity: '36',
        expiresOn: null,
        createdById: 4,
        unitCost: '2.00',
        expenseItemId: 81,
      },
    );

    expect(fake.createdLots).toMatchObject([
      { supplyId: 24, quantity: '36', unitCost: '2.00', expenseItemId: 81 },
    ]);
  });
});
