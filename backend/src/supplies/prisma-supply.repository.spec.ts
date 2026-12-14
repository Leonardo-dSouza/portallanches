import { Prisma, type PrismaClient } from '../generated/prisma/client.js';
import { FakeProductChangeWriter } from '../products/product-change-fakes.fixture.js';
import { PrismaSupplyRepository } from './prisma-supply.repository.js';
import type { SupplyData } from './supply-repository.js';

const candidate = (productId: number, componentCount: number) => ({
  quantity: new Prisma.Decimal('1'),
  product: {
    id: productId,
    name: 'Coca Cola 2l',
    salePrice: new Prisma.Decimal('12'),
    active: true,
    _count: { components: componentCount },
  },
});

/** Banco e transação do insumo: os produtos que usam o insumo e o insumo gravado. */
class FakeSupplyDb {
  readonly supplyUpdates: unknown[] = [];

  constructor(private readonly candidates: unknown[]) {}

  readonly productComponent = { findMany: async () => this.candidates };

  readonly supply = {
    update: async (args: unknown) => {
      this.supplyUpdates.push(args);
      return {
        id: 4,
        name: 'Coca Cola 2l',
        countUnit: 'un',
        minStock: null,
        unitCost: null,
        deductOnSale: true,
        dailyCount: false,
        sectionId: null,
        active: true,
        packages: [],
        components: this.candidates,
      };
    },
  };

  async $transaction<T>(work: (tx: this) => Promise<T>): Promise<T> {
    return work(this);
  }
}

const supplyData = (salePrice?: string | null): SupplyData => ({
  name: 'Coca Cola 2l',
  nameKey: 'coca cola 2l',
  countUnit: 'un',
  minStock: null,
  deductOnSale: true,
  dailyCount: false,
  sectionId: null,
  active: true,
  packages: [],
  salePrice,
});

function repoOver(db: FakeSupplyDb, products: FakeProductChangeWriter) {
  return new PrismaSupplyRepository(db as unknown as PrismaClient, products);
}

describe('PrismaSupplyRepository.update grava o preço pela porta do produto (Bloco 6)', () => {
  it('com preço: troca o preço do produto 1:1 na mesma transação', async () => {
    const products = new FakeProductChangeWriter();
    const db = new FakeSupplyDb([candidate(9, 1)]);

    await repoOver(db, products).update(4, supplyData('13.50'), '2026-12-14');

    expect(products.changes).toEqual([
      { productId: 9, change: { salePrice: '13.50' }, today: '2026-12-14' },
    ]);
    expect(db.supplyUpdates).toHaveLength(1);
  });

  it('sem produto 1:1 (lanche com vários insumos): não troca preço nenhum', async () => {
    const products = new FakeProductChangeWriter();
    const db = new FakeSupplyDb([candidate(9, 3)]);

    await repoOver(db, products).update(4, supplyData('13.50'), '2026-12-14');

    expect(products.changes).toEqual([]);
  });

  it('sem preço no pedido: nem procura o produto', async () => {
    const products = new FakeProductChangeWriter();
    const db = new FakeSupplyDb([candidate(9, 1)]);

    const saved = await repoOver(db, products).update(
      4,
      supplyData(undefined),
      '2026-12-14',
    );

    expect(products.changes).toEqual([]);
    expect(saved.saleProduct).toEqual({
      id: 9,
      name: 'Coca Cola 2l',
      salePrice: '12.00',
    });
  });
});
