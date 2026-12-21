import {
  FakeAliasRepository,
  FakeShortcutRepository,
} from './learning-fakes.fixture.js';

const clock = () => new Date('2026-12-20T22:00:00.000Z');

describe('FakeAliasRepository', () => {
  it('apelido repetido troca os itens; apagar some', async () => {
    const aliases = new FakeAliasRepository(clock);
    const first = await aliases.save({
      kind: 'PRODUCT',
      alias: 'coca',
      itemIds: [1],
      createdBy: 1,
    });
    await aliases.save({
      kind: 'PRODUCT',
      alias: 'coca',
      itemIds: [1, 5],
      createdBy: 1,
    });
    await aliases.save({
      kind: 'SUPPLY',
      alias: 'coca',
      itemIds: [9],
      createdBy: 1,
    });

    expect(await aliases.list('PRODUCT')).toEqual([
      { ...first, itemIds: [1, 5] },
    ]);
    expect(await aliases.remove(first.id)).toBe(true);
    expect(await aliases.remove(first.id)).toBe(false);
    expect(await aliases.list('SUPPLY')).toHaveLength(1);
  });
});

describe('FakeShortcutRepository', () => {
  it('só o dono vê, renomeia e apaga', async () => {
    const shortcuts = new FakeShortcutRepository(clock);
    const created = await shortcuts.create(1, {
      label: 'Cocas',
      tool: 't',
      input: {},
    });

    expect(await shortcuts.find(2, created.id)).toBeNull();
    expect(await shortcuts.rename(2, created.id, 'x')).toBe(false);
    expect(await shortcuts.remove(2, created.id)).toBe(false);
    expect(await shortcuts.list(2)).toEqual([]);

    expect(await shortcuts.rename(1, created.id, 'Coca')).toBe(true);
    expect(await shortcuts.find(1, created.id)).toMatchObject({
      label: 'Coca',
    });
    expect(await shortcuts.remove(1, created.id)).toBe(true);
    expect(await shortcuts.list(1)).toEqual([]);
  });
});
