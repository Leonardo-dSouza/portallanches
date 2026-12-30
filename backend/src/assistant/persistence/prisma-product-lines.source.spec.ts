import type { PrismaClient } from '../../generated/prisma/client.js';
import { PrismaProductLinesSource } from './prisma-product-lines.source.js';
import { FakeAliasRepository } from './learning-fakes.fixture.js';

const noAliases = () => new FakeAliasRepository(() => new Date());

const decimal = (value: string) => ({ toString: () => value });

/** Prisma em memória: guarda os filtros de cada consulta e devolve linhas fixas. */
class FakeProductLinesPrisma {
  readonly queries: Record<string, unknown[]> = {
    items: [],
    products: [],
    closings: [],
  };
  firstClosing: { businessDate: Date } | null = {
    businessDate: new Date('2026-09-12T00:00:00.000Z'),
  };

  orderItem = {
    findMany: async (args: unknown) => {
      this.queries.items.push(args);
      return [
        {
          productId: 1,
          quantity: 2,
          unitPrice: decimal('7.00'),
          discount: decimal('0.00'),
          order: { type: 'COUNTER' },
        },
        {
          productId: 1,
          quantity: 1,
          unitPrice: decimal('9.90'),
          discount: decimal('0.00'),
          order: { type: 'IFOOD' },
        },
        {
          productId: 1,
          quantity: 1,
          unitPrice: decimal('7.00'),
          discount: decimal('0.00'),
          order: { type: null },
        },
      ];
    },
  };

  product = {
    findMany: async (args: { where?: unknown }) => {
      this.queries.products.push(args);
      if (args.where) {
        return [
          {
            id: 14,
            name: 'Combo 03',
            bundleItems: [{ itemProductId: 10, quantity: 3 }],
          },
        ];
      }
      return [
        {
          id: 1,
          name: 'Coca-Cola Lata',
          active: true,
          category: { name: 'Refrigerantes' },
        },
      ];
    },
  };

  dailyClosing = {
    findFirst: async (args: unknown) => {
      this.queries.closings.push(args);
      return this.firstClosing;
    },
  };

  asClient(): PrismaClient {
    return this as unknown as PrismaClient;
  }
}

describe('PrismaProductLinesSource', () => {
  it('linhas dos pedidos não cancelados do período, só dos ids pedidos, com o canal', async () => {
    const prisma = new FakeProductLinesPrisma();
    const source = new PrismaProductLinesSource(prisma.asClient(), noAliases());

    const lines = await source.lines('2026-11-01', '2026-11-30', [1, 14]);

    expect(lines).toEqual([
      {
        productId: 1,
        quantity: 2,
        unitPrice: '7.00',
        discount: '0.00',
        channel: 'STORE',
      },
      {
        productId: 1,
        quantity: 1,
        unitPrice: '9.90',
        discount: '0.00',
        channel: 'IFOOD',
      },
      {
        productId: 1,
        quantity: 1,
        unitPrice: '7.00',
        discount: '0.00',
        channel: 'STORE',
      },
    ]);
    expect(prisma.queries.items[0]).toMatchObject({
      where: {
        productId: { in: [1, 14] },
        order: {
          canceledAt: null,
          closing: {
            businessDate: {
              gte: new Date('2026-11-01'),
              lte: new Date('2026-11-30'),
            },
          },
        },
      },
    });
  });

  it('combos: só produtos com itens dentro, com o nome', async () => {
    const prisma = new FakeProductLinesPrisma();
    const source = new PrismaProductLinesSource(prisma.asClient(), noAliases());

    const bundles = await source.bundles();

    expect(bundles).toEqual([
      { id: 14, name: 'Combo 03', items: [{ productId: 10, quantity: 3 }] },
    ]);
    expect(prisma.queries.products[0]).toMatchObject({
      where: { bundleItems: { some: {} } },
    });
  });

  it('catálogo inteiro, desativados também, com o nome da categoria', async () => {
    const prisma = new FakeProductLinesPrisma();
    const source = new PrismaProductLinesSource(prisma.asClient(), noAliases());

    const products = await source.products();

    expect(products).toEqual([
      {
        id: 1,
        name: 'Coca-Cola Lata',
        category: 'Refrigerantes',
        active: true,
      },
    ]);
    expect(prisma.queries.products[0]).not.toHaveProperty('where');
  });

  it('primeira venda: o fechamento mais antigo com pedido não cancelado; sem nenhum, null', async () => {
    const prisma = new FakeProductLinesPrisma();
    const source = new PrismaProductLinesSource(prisma.asClient(), noAliases());

    expect(await source.firstSaleDate()).toBe('2026-09-12');
    expect(prisma.queries.closings[0]).toMatchObject({
      where: { orders: { some: { canceledAt: null } } },
      orderBy: { businessDate: 'asc' },
    });
    prisma.firstClosing = null;
    expect(await source.firstSaleDate()).toBeNull();
  });

  it('apelidos: só os de produto', async () => {
    const aliasBook = noAliases();
    await aliasBook.save({
      kind: 'PRODUCT',
      alias: 'leite ninho',
      itemIds: [24],
      createdBy: 1,
    });
    await aliasBook.save({
      kind: 'SUPPLY',
      alias: 'mucarela',
      itemIds: [12],
      createdBy: 1,
    });
    const source = new PrismaProductLinesSource(
      new FakeProductLinesPrisma().asClient(),
      aliasBook,
    );

    expect(await source.aliases()).toMatchObject([
      { alias: 'leite ninho', itemIds: [24] },
    ]);
  });
});
