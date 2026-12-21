import type { PrismaClient } from '../../generated/prisma/client.js';
import { FakeAliasRepository } from './learning-fakes.fixture.js';
import { PrismaSupplyCatalogSource } from './prisma-supply-catalog.source.js';

const noAliases = () => new FakeAliasRepository(() => new Date());

/** Prisma em memória dos insumos: guarda a consulta e devolve as linhas fixas. */
class FakeSupplyCatalogPrisma {
  readonly queries: unknown[] = [];

  supply = {
    findMany: async (args: unknown) => {
      this.queries.push(args);
      return [
        {
          id: 10,
          name: 'Pão de hambúrguer',
          countUnit: 'un',
          active: true,
          section: { name: 'Pães' },
        },
        {
          id: 40,
          name: 'Sacola',
          countUnit: 'un',
          active: false,
          section: null,
        },
      ];
    },
  };

  asClient(): PrismaClient {
    return this as unknown as PrismaClient;
  }
}

describe('PrismaSupplyCatalogSource', () => {
  it('todos os insumos, com a seção como categoria (sem seção, vazia)', async () => {
    const prisma = new FakeSupplyCatalogPrisma();
    const source = new PrismaSupplyCatalogSource(
      prisma.asClient(),
      noAliases(),
    );

    const supplies = await source.supplies();

    expect(supplies).toEqual([
      {
        id: 10,
        name: 'Pão de hambúrguer',
        category: 'Pães',
        active: true,
        countUnit: 'un',
      },
      { id: 40, name: 'Sacola', category: '', active: false, countUnit: 'un' },
    ]);
    expect(prisma.queries[0]).not.toHaveProperty('where');
  });

  it('apelidos: só os de insumo', async () => {
    const aliasBook = noAliases();
    await aliasBook.save({
      kind: 'SUPPLY',
      alias: 'mucarela',
      itemIds: [12],
      createdBy: 1,
    });
    await aliasBook.save({
      kind: 'PRODUCT',
      alias: 'coca',
      itemIds: [1],
      createdBy: 1,
    });
    const source = new PrismaSupplyCatalogSource(
      new FakeSupplyCatalogPrisma().asClient(),
      aliasBook,
    );

    expect(await source.aliases()).toMatchObject([
      { alias: 'mucarela', itemIds: [12] },
    ]);
  });
});
