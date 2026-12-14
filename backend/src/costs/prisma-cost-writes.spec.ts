import { ConflictException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { Prisma, type PrismaClient } from '../generated/prisma/client.js';
import type { CostApplyInput } from './cost-repository.js';
import { costSnapshotFixture } from './cost-fakes.fixture.js';
import { FakeProductChangeWriter } from '../products/product-change-fakes.fixture.js';
import { PrismaCostRepository } from './prisma-cost.repository.js';
import { applyCostChanges } from './prisma-cost-writes.js';

const PRODUCTS = new FakeProductChangeWriter();

interface RecordedCall {
  model: string;
  op: string;
  args: unknown;
}

/** Transação fake do Prisma para `applyCostChanges`: guarda cada escrita na ordem em que veio. */
class FakeCostTx {
  readonly calls: RecordedCall[] = [];
  lastChangeSetId: number | null = 7;
  recipeIdsBySupply = new Map<number, number>();
  basePrices = new Map<number, string | null>();

  private record(model: string, op: string, args: unknown): void {
    this.calls.push({ model, op, args });
  }

  writes(): string[] {
    return this.calls.map((c) => `${c.model}.${c.op}`);
  }

  argsOf(model: string, op: string): unknown[] {
    return this.calls
      .filter((c) => c.model === model && c.op === op)
      .map((c) => c.args);
  }

  $executeRaw = async (): Promise<number> => {
    this.record('$', 'lock', null);
    return 1;
  };

  readonly costChangeSet = {
    findFirst: async () =>
      this.lastChangeSetId === null ? null : { id: this.lastChangeSetId },
    create: async (args: unknown) => {
      this.record('costChangeSet', 'create', args);
      return { id: 8 };
    },
  };

  readonly supply = {
    findMany: async (args: { where: { id: { in: number[] } } }) =>
      args.where.id.in.map((id) => {
        const price = this.basePrices.get(id) ?? null;
        return {
          id,
          basePrice: price === null ? null : new Prisma.Decimal(price),
        };
      }),
    update: async (args: unknown) => this.record('supply', 'update', args),
  };

  readonly supplyRecipe = {
    deleteMany: async (args: unknown) =>
      this.record('supplyRecipe', 'deleteMany', args),
    findUnique: async (args: { where: { supplyId: number } }) => {
      const id = this.recipeIdsBySupply.get(args.where.supplyId);
      return id === undefined ? null : { id };
    },
    create: async (args: unknown) =>
      this.record('supplyRecipe', 'create', args),
    update: async (args: unknown) =>
      this.record('supplyRecipe', 'update', args),
  };

  readonly supplyRecipeItem = {
    deleteMany: async (args: unknown) =>
      this.record('supplyRecipeItem', 'deleteMany', args),
  };

  readonly productComponent = {
    deleteMany: async (args: unknown) =>
      this.record('productComponent', 'deleteMany', args),
    createMany: async (args: unknown) =>
      this.record('productComponent', 'createMany', args),
  };

  readonly supplyCostHistory = {
    createMany: async (args: unknown) =>
      this.record('supplyCostHistory', 'createMany', args),
  };

  asTx(): Prisma.TransactionClient {
    return this as unknown as Prisma.TransactionClient;
  }
}

function applyInput(overrides: Partial<CostApplyInput> = {}): CostApplyInput {
  return {
    after: costSnapshotFixture(),
    changes: {
      basePrices: [],
      recipes: [],
      removedRecipeSupplyIds: [],
      components: [],
      salePrices: [],
    },
    supplyChanges: [],
    summary: 'teste',
    basedOnChangeSetId: 7,
    userId: 1,
    today: '2026-12-13',
    ...overrides,
  };
}

describe('applyCostChanges', () => {
  it('trava, confere o último lote e grava o cabeçalho mesmo sem mudanças de insumo', async () => {
    const tx = new FakeCostTx();
    const id = await applyCostChanges(tx.asTx(), applyInput(), PRODUCTS);
    expect(id).toBe(8);
    expect(tx.writes()).toEqual(['$.lock', 'costChangeSet.create']);
    expect(tx.argsOf('costChangeSet', 'create')).toEqual([
      { data: { createdById: 1, summary: 'teste' } },
    ]);
  });

  it('recusa com 409 quando o rascunho é de um lote antigo', async () => {
    const tx = new FakeCostTx();
    tx.lastChangeSetId = 9;
    await expect(
      applyCostChanges(
        tx.asTx(),
        applyInput({ basedOnChangeSetId: 7 }),
        PRODUCTS,
      ),
    ).rejects.toThrow(ConflictException);
    expect(tx.writes()).toEqual(['$.lock']);
  });

  it('o primeiro lote vale com rascunho sem base (null)', async () => {
    const tx = new FakeCostTx();
    tx.lastChangeSetId = null;
    await expect(
      applyCostChanges(
        tx.asTx(),
        applyInput({ basedOnChangeSetId: null }),
        PRODUCTS,
      ),
    ).resolves.toBe(8);
  });

  it('grava o insumo com o depois do retrato e o histórico com o preço base de antes', async () => {
    const tx = new FakeCostTx();
    tx.basePrices.set(1, '30');
    const input = applyInput({
      supplyChanges: [
        { supplyId: 1, name: 'Acém', before: '30.00', after: '36.90' },
        { supplyId: 99, name: 'Sumiu', before: null, after: '1.00' },
      ],
    });
    await applyCostChanges(tx.asTx(), input, PRODUCTS);
    expect(tx.argsOf('supply', 'update')).toEqual([
      {
        where: { id: 1 },
        data: {
          unitCost: '36.90',
          basePrice: '36.90',
          baseQuantity: '1',
          baseLabel: null,
        },
      },
    ]);
    const [history] = tx.argsOf('supplyCostHistory', 'createMany') as {
      data: Record<string, unknown>[];
    }[];
    expect(history.data[0]).toMatchObject({
      changeSetId: 8,
      supplyId: 1,
      oldUnitCost: '30.00',
      newUnitCost: '36.90',
      oldBasePrice: '30.00',
      newBasePrice: '36.90',
    });
    expect(history.data[1]).toMatchObject({
      supplyId: 99,
      oldBasePrice: null,
      newBasePrice: null,
      baseQuantity: null,
      baseLabel: null,
    });
  });

  it('apaga as fichas removidas, cria a nova e troca os itens da que já existe', async () => {
    const tx = new FakeCostTx();
    tx.recipeIdsBySupply.set(10, 50);
    const recipes = [
      {
        supplyId: 10,
        yieldQuantity: '30',
        items: [{ supplyId: 1, quantity: '2' }],
      },
      {
        supplyId: 11,
        yieldQuantity: '5',
        items: [{ supplyId: 2, quantity: '1' }],
      },
    ];
    const input = applyInput({
      changes: {
        ...applyInput().changes,
        recipes,
        removedRecipeSupplyIds: [12],
      },
    });
    await applyCostChanges(tx.asTx(), input, PRODUCTS);
    expect(tx.argsOf('supplyRecipe', 'deleteMany')).toEqual([
      { where: { supplyId: { in: [12] } } },
    ]);
    expect(tx.argsOf('supplyRecipeItem', 'deleteMany')).toEqual([
      { where: { recipeId: 50 } },
    ]);
    expect(tx.argsOf('supplyRecipe', 'update')).toEqual([
      {
        where: { id: 50 },
        data: {
          yieldQuantity: '30',
          items: { create: [{ supplyId: 1, quantity: '2' }] },
        },
      },
    ]);
    expect(tx.argsOf('supplyRecipe', 'create')).toEqual([
      {
        data: {
          supplyId: 11,
          yieldQuantity: '5',
          items: { create: [{ supplyId: 2, quantity: '1' }] },
        },
      },
    ]);
  });

  it('troca os componentes do produto e não cria nada quando a lista nova é vazia', async () => {
    const tx = new FakeCostTx();
    const components = [
      { productId: 3, components: [{ supplyId: 1, quantity: '0.1' }] },
      { productId: 4, components: [] },
    ];
    const input = applyInput({
      changes: { ...applyInput().changes, components },
    });
    await applyCostChanges(tx.asTx(), input, PRODUCTS);
    expect(tx.argsOf('productComponent', 'deleteMany')).toEqual([
      { where: { productId: 3 } },
      { where: { productId: 4 } },
    ]);
    expect(tx.argsOf('productComponent', 'createMany')).toEqual([
      { data: [{ productId: 3, supplyId: 1, quantity: '0.1' }] },
    ]);
  });
});

describe('preço de venda no lote de Custos (Bloco 6, 2026-12-14)', () => {
  it('grava cada preço novo pela porta do produto, com a data do lote', async () => {
    const products = new FakeProductChangeWriter();
    const input = applyInput();
    input.changes.salePrices = [{ productId: 9, salePrice: '19.90' }];

    await applyCostChanges(new FakeCostTx().asTx(), input, products);

    expect(products.changes).toEqual([
      { productId: 9, change: { salePrice: '19.90' }, today: '2026-12-13' },
    ]);
  });

  it('o repositório aplica o lote numa transação e devolve o id dele', async () => {
    const tx = new FakeCostTx();
    const db = { $transaction: <T>(work: (t: unknown) => T): T => work(tx) };
    const repo = new PrismaCostRepository(
      db as unknown as PrismaClient,
      new FakeProductChangeWriter(),
    );

    await expect(repo.apply(applyInput())).resolves.toBe(8);
  });
});
