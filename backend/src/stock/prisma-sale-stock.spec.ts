import { ConflictException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaSaleStock } from './prisma-sale-stock.js';
import { STOCK_OUT } from './stock-out.js';

interface FakeLot {
  id: number;
  supplyId: number;
  remaining: number;
  expiresOn: Date | null;
}

interface FakeMove {
  supplyId: number;
  lotId: number;
  orderId: number | null;
  staffConsumptionId: number | null;
  kind: string;
  quantity: Prisma.Decimal;
  createdById: number;
}

interface FakeOversale {
  supplyId: number;
  orderId: number | null;
  staffConsumptionId: number | null;
  quantity: string;
}

/** Transação fake do Prisma para testar `PrismaSaleStock` sem tocar no banco. */
class FakeSaleTx {
  lots: FakeLot[] = [];
  supplies = new Map<number, string>();
  movements: FakeMove[] = [];
  oversales: FakeOversale[] = [];

  $queryRaw = async () => [];

  readonly supply = {
    findMany: async (args: { where: { id: { in: number[] } } }) =>
      args.where.id.in
        .filter((id) => this.supplies.has(id))
        .map((id) => ({ id, name: this.supplies.get(id)! })),
    findUniqueOrThrow: async (args: { where: { id: number } }) => {
      const name = this.supplies.get(args.where.id);
      if (!name) throw new Error(`Supply ${args.where.id} not found`);
      return { name };
    },
  };

  readonly stockLot = {
    findMany: async (args: { where: { supplyId: number } }) =>
      this.lots
        .filter((l) => l.supplyId === args.where.supplyId && l.remaining > 0)
        .map((l) => ({
          id: l.id,
          remaining: new Prisma.Decimal(l.remaining),
          expiresOn: l.expiresOn,
        })),
    update: async (args: {
      where: { id: number };
      data: { remaining: { increment?: string; decrement?: string } };
    }) => {
      const lot = this.lots.find((l) => l.id === args.where.id)!;
      const { increment, decrement } = args.data.remaining;
      if (increment !== undefined) lot.remaining += Number(increment);
      if (decrement !== undefined) lot.remaining -= Number(decrement);
      return lot;
    },
  };

  readonly stockMovement = {
    findMany: async (args: {
      where: {
        orderId?: number;
        staffConsumptionId?: number;
        kind: { in: string[] };
      };
    }) =>
      this.movements.filter(
        (m) =>
          (args.where.orderId === undefined ||
            m.orderId === args.where.orderId) &&
          (args.where.staffConsumptionId === undefined ||
            m.staffConsumptionId === args.where.staffConsumptionId) &&
          args.where.kind.in.includes(m.kind),
      ),
    create: async (args: {
      data: {
        supplyId: number;
        lotId: number;
        orderId: number | null;
        staffConsumptionId: number | null;
        kind: string;
        quantity: string;
        createdById: number;
      };
    }) => {
      const move: FakeMove = {
        ...args.data,
        quantity: new Prisma.Decimal(args.data.quantity),
      };
      this.movements.push(move);
      return move;
    },
  };

  readonly stockOversale = {
    findMany: async (args: {
      where: { orderId?: number; staffConsumptionId?: number };
    }) =>
      this.oversales
        .filter(
          (o) =>
            (args.where.orderId === undefined ||
              o.orderId === args.where.orderId) &&
            (args.where.staffConsumptionId === undefined ||
              o.staffConsumptionId === args.where.staffConsumptionId),
        )
        .map((o) => ({
          supplyId: o.supplyId,
          quantity: new Prisma.Decimal(o.quantity),
        })),
    deleteMany: async (args: {
      where: { orderId?: number; staffConsumptionId?: number };
    }) => {
      this.oversales = this.oversales.filter(
        (o) =>
          !(
            (args.where.orderId === undefined ||
              o.orderId === args.where.orderId) &&
            (args.where.staffConsumptionId === undefined ||
              o.staffConsumptionId === args.where.staffConsumptionId)
          ),
      );
      return { count: 0 };
    },
    create: async (args: { data: FakeOversale }) => {
      this.oversales.push(args.data);
      return args.data;
    },
  };
}

describe('PrismaSaleStock.syncSale (política block vs allow)', () => {
  it('block com saldo 0 e necessidade 1 lança STOCK_OUT sem gravar movimento nem oversale', async () => {
    const tx = new FakeSaleTx();
    tx.supplies.set(176, 'Coca-Cola Zero 600ml');
    const saleStock = new PrismaSaleStock();

    const attempt = saleStock.syncSale(
      tx as unknown as Prisma.TransactionClient,
      { orderId: 10 },
      2,
      [{ supplyId: 176, milli: 1000 }],
      'block',
    );

    await expect(attempt).rejects.toThrow(ConflictException);
    const err = (await attempt.catch((e: unknown) => e)) as ConflictException;
    expect(err.getResponse()).toMatchObject({
      code: STOCK_OUT,
      items: [
        {
          supplyId: 176,
          supplyName: 'Coca-Cola Zero 600ml',
          available: '0',
          needed: '1',
        },
      ],
    });
    expect(tx.movements).toEqual([]);
    expect(tx.oversales).toEqual([]);
  });

  it('block em edição devolve a baixa anterior antes de checar e permite salvar', async () => {
    const tx = new FakeSaleTx();
    tx.supplies.set(176, 'Coca-Cola Zero 600ml');
    tx.lots.push({ id: 1, supplyId: 176, remaining: 0, expiresOn: null });
    tx.movements.push({
      supplyId: 176,
      lotId: 1,
      orderId: 10,
      staffConsumptionId: null,
      kind: 'SALE',
      quantity: new Prisma.Decimal('-1'),
      createdById: 2,
    });
    const saleStock = new PrismaSaleStock();

    const shortfalls = await saleStock.syncSale(
      tx as unknown as Prisma.TransactionClient,
      { orderId: 10 },
      2,
      [{ supplyId: 176, milli: 1000 }],
      'block',
    );

    expect(shortfalls).toEqual([]);
    expect(tx.lots[0].remaining).toBe(0);
    expect(tx.movements.map((m) => m.kind)).toEqual([
      'SALE',
      'SALE_RETURN',
      'SALE',
    ]);
  });

  // Revisão de 2026-12-02: pedido com venda além do saldo ("Conferir") dava 409 ao trocar só o pagamento.
  it('block em edição sem aumentar o insumo não barra a falta antiga: refaz a venda além do saldo', async () => {
    const tx = new FakeSaleTx();
    tx.supplies.set(176, 'Coca-Cola Zero 600ml');
    tx.oversales.push({
      supplyId: 176,
      orderId: 10,
      staffConsumptionId: null,
      quantity: '1',
    });
    const saleStock = new PrismaSaleStock();

    const shortfalls = await saleStock.syncSale(
      tx as unknown as Prisma.TransactionClient,
      { orderId: 10 },
      2,
      [{ supplyId: 176, milli: 1000 }],
      'block',
    );

    expect(shortfalls).toEqual([
      { supplyId: 176, supplyName: 'Coca-Cola Zero 600ml', missing: '1' },
    ]);
    expect(tx.oversales).toHaveLength(1);
  });

  it('block em edição que aumenta o insumo além do saldo barra com 409', async () => {
    const tx = new FakeSaleTx();
    tx.supplies.set(176, 'Coca-Cola Zero 600ml');
    tx.lots.push({ id: 1, supplyId: 176, remaining: 0, expiresOn: null });
    tx.movements.push({
      supplyId: 176,
      lotId: 1,
      orderId: 10,
      staffConsumptionId: null,
      kind: 'SALE',
      quantity: new Prisma.Decimal('-1'),
      createdById: 2,
    });
    const saleStock = new PrismaSaleStock();

    await expect(
      saleStock.syncSale(
        tx as unknown as Prisma.TransactionClient,
        { orderId: 10 },
        2,
        [{ supplyId: 176, milli: 2000 }],
        'block',
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('block com dois insumos faltando lança um único erro listando os dois', async () => {
    const tx = new FakeSaleTx();
    tx.supplies.set(176, 'Coca-Cola Zero 600ml');
    tx.supplies.set(12, 'Pão de Hambúrguer');
    tx.lots.push({ id: 1, supplyId: 12, remaining: 1, expiresOn: null });
    const saleStock = new PrismaSaleStock();

    const attempt = saleStock.syncSale(
      tx as unknown as Prisma.TransactionClient,
      { orderId: 10 },
      2,
      [
        { supplyId: 176, milli: 1000 },
        { supplyId: 12, milli: 3000 },
      ],
      'block',
    );

    const err = (await attempt.catch((e: unknown) => e)) as ConflictException;
    expect(err).toBeInstanceOf(ConflictException);
    expect(err.getResponse()).toEqual({
      code: STOCK_OUT,
      message:
        'Sem estoque no sistema: Coca-Cola Zero 600ml (tem 0, pedido pede 1); Pão de Hambúrguer (tem 1, pedido pede 3). Tire o item ou corrija o saldo.',
      items: [
        {
          supplyId: 176,
          supplyName: 'Coca-Cola Zero 600ml',
          available: '0',
          needed: '1',
        },
        {
          supplyId: 12,
          supplyName: 'Pão de Hambúrguer',
          available: '1',
          needed: '3',
        },
      ],
    });
    // Nenhum lote foi baixado porque toda checagem acontece antes de takeSaleFromLot.
    expect(tx.lots[0].remaining).toBe(1);
    expect(tx.movements).toEqual([]);
  });

  it('allow (consumo interno) com saldo 0 grava StockOversale e devolve shortfall', async () => {
    const tx = new FakeSaleTx();
    tx.supplies.set(176, 'Coca-Cola Zero 600ml');
    const saleStock = new PrismaSaleStock();

    const shortfalls = await saleStock.syncSale(
      tx as unknown as Prisma.TransactionClient,
      { staffConsumptionId: 5 },
      2,
      [{ supplyId: 176, milli: 1000 }],
      'allow',
    );

    expect(shortfalls).toEqual([
      {
        supplyId: 176,
        supplyName: 'Coca-Cola Zero 600ml',
        missing: '1',
      },
    ]);
    expect(tx.oversales).toEqual([
      {
        supplyId: 176,
        orderId: null,
        staffConsumptionId: 5,
        quantity: '1',
      },
    ]);
  });
});
