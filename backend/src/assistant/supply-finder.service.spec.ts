import type { ItemAlias } from './domain/item-search.js';
import { SupplyFinderService } from './supply-finder.service.js';
import type { SupplyCatalogReader, SupplyItem } from './tools/tool-reads.js';

class FakeSupplyCatalog implements SupplyCatalogReader {
  constructor(
    private readonly items: SupplyItem[],
    private readonly known: ItemAlias[] = [],
  ) {}

  async supplies(): Promise<SupplyItem[]> {
    return this.items;
  }

  async aliases(): Promise<ItemAlias[]> {
    return this.known;
  }
}

const supply = (id: number, name: string, active = true): SupplyItem => ({
  id,
  name,
  category: 'Pães',
  active,
  countUnit: 'un',
});

const BREADS = [
  supply(1, 'Pão de Hambúrguer'),
  supply(2, 'Pão de Hot Dog'),
  supply(3, 'Pão Antigo', false),
  supply(4, 'Pão Francês'),
];

describe('SupplyFinderService', () => {
  it('só entre os pedidos e ativos, na ordem de quem pede', async () => {
    const finder = new SupplyFinderService(new FakeSupplyCatalog(BREADS));
    const among = [{ id: 2 }, { id: 3 }, { id: 1 }];
    expect(await finder.find('pão', among)).toEqual({
      chosen: null,
      options: [2, 1],
    });
    expect((await finder.find('pão francês', among)).options).toEqual([]);
  });

  it('usa os apelidos ensinados', async () => {
    const aliases = [{ alias: 'paozinho', itemIds: [1] }];
    const finder = new SupplyFinderService(
      new FakeSupplyCatalog(BREADS, aliases),
    );
    expect(await finder.find('pãozinho', BREADS)).toEqual({
      chosen: 1,
      options: [1],
    });
  });
});
