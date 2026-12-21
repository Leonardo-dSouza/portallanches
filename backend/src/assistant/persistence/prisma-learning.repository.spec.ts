import { FakeAssistantPrisma } from './fake-assistant-prisma.fixture.js';
import { PrismaAliasRepository } from './prisma-alias.repository.js';
import { PrismaShortcutRepository } from './prisma-shortcut.repository.js';

const at = new Date('2026-12-20T22:00:00.000Z');

describe('PrismaAliasRepository', () => {
  it('apelido repetido (kind + alias) troca os itens', async () => {
    const prisma = new FakeAssistantPrisma();
    const saved = {
      id: 1,
      kind: 'PRODUCT',
      alias: 'coca',
      itemIds: [1, 5],
      createdBy: 1,
      createdAt: at,
    };
    prisma.aliasRows = [saved];
    const repository = new PrismaAliasRepository(prisma.asClient());

    const result = await repository.save({
      kind: 'PRODUCT',
      alias: 'coca',
      itemIds: [1, 5],
      createdBy: 1,
    });

    expect(result).toEqual(saved);
    expect(prisma.argsOf('assistantItemAlias', 'upsert')[0]).toMatchObject({
      where: { kind_alias: { kind: 'PRODUCT', alias: 'coca' } },
      update: { itemIds: [1, 5], createdBy: 1 },
    });
  });

  it('lista pelo tipo e apaga pelo id', async () => {
    const prisma = new FakeAssistantPrisma();
    const repository = new PrismaAliasRepository(prisma.asClient());

    await repository.list('SUPPLY');
    expect(await repository.remove(7)).toBe(false);
    prisma.deletedCount = 1;
    expect(await repository.remove(7)).toBe(true);

    expect(prisma.argsOf('assistantItemAlias', 'findMany')[0]).toMatchObject({
      where: { kind: 'SUPPLY' },
    });
    expect(prisma.argsOf('assistantItemAlias', 'deleteMany')[0]).toEqual({
      where: { id: 7 },
    });
  });
});

describe('PrismaShortcutRepository', () => {
  const shortcut = {
    id: 3,
    label: 'Cocas',
    tool: 'get_product_sales',
    input: { busca: 'coca' },
    createdAt: at,
  };

  it('toda operação filtra pelo dono', async () => {
    const prisma = new FakeAssistantPrisma();
    const repository = new PrismaShortcutRepository(prisma.asClient());

    await repository.list(1);
    await repository.find(1, 3);
    await repository.rename(1, 3, 'Coca');
    await repository.remove(1, 3);

    expect(prisma.argsOf('assistantShortcut', 'findMany')[0]).toMatchObject({
      where: { userId: 1 },
      orderBy: { id: 'asc' },
    });
    expect(prisma.argsOf('assistantShortcut', 'findFirst')[0]).toMatchObject({
      where: { id: 3, userId: 1 },
    });
    expect(prisma.argsOf('assistantShortcut', 'updateMany')[0]).toEqual({
      where: { id: 3, userId: 1 },
      data: { label: 'Coca' },
    });
    expect(prisma.argsOf('assistantShortcut', 'deleteMany')[0]).toEqual({
      where: { id: 3, userId: 1 },
    });
  });

  it('atalho de outro usuário: null e false', async () => {
    const prisma = new FakeAssistantPrisma();
    const repository = new PrismaShortcutRepository(prisma.asClient());

    expect(await repository.find(2, 3)).toBeNull();
    expect(await repository.rename(2, 3, 'x')).toBe(false);
    expect(await repository.remove(2, 3)).toBe(false);
  });

  it('cria com o dono e devolve o gravado', async () => {
    const prisma = new FakeAssistantPrisma();
    prisma.shortcutRows = [shortcut];
    const repository = new PrismaShortcutRepository(prisma.asClient());

    const created = await repository.create(1, {
      label: 'Cocas',
      tool: 'get_product_sales',
      input: { busca: 'coca' },
    });

    expect(created).toEqual(shortcut);
    expect(prisma.argsOf('assistantShortcut', 'create')[0]).toMatchObject({
      data: {
        userId: 1,
        label: 'Cocas',
        tool: 'get_product_sales',
        input: { busca: 'coca' },
      },
    });
  });
});
