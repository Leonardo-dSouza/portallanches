// Catálogo sintético de insumos com seção (nomes genéricos): cinco pães para "quanto pão pedir?", uma Coca
// sem controle de estoque e insumos dos outros fakes (Queijo 12, Coca 2L 30, Maionese 31).
import { PAO } from './tool-fakes.fixture.js';
import type { ItemAlias } from '../domain/item-search.js';
import type {
  AliasReader,
  SupplyCatalogReader,
  SupplyItem,
} from './tool-reads.js';

const supply = (
  id: number,
  name: string,
  category: string,
  countUnit = 'un',
): SupplyItem => ({ id, name, category, active: true, countUnit });

export const PAES = [PAO, 11, 13, 14, 15];

export const SUPPLY_CATALOG: SupplyItem[] = [
  supply(PAO, 'Pão de hambúrguer', 'Pães'),
  supply(11, 'Pão de hot dog', 'Pães'),
  supply(13, 'Pão brioche', 'Pães'),
  supply(14, 'Pão australiano', 'Pães'),
  supply(15, 'Pão francês', 'Pães'),
  supply(12, 'Queijo mussarela', 'Frios', 'kg'),
  supply(30, 'Coca 2L', 'Bebidas'),
  supply(32, 'Coca 2,5L', 'Bebidas'),
  supply(31, 'Maionese', 'Molhos', 'kg'),
];

/** Insumos do cadastro, com a seção do estoque como categoria. */
export class FakeSupplyCatalog implements SupplyCatalogReader {
  constructor(
    private readonly items: SupplyItem[] = SUPPLY_CATALOG,
    private readonly aliasBook: AliasReader | null = null,
  ) {}

  async supplies(): Promise<SupplyItem[]> {
    return this.items;
  }

  async aliases(): Promise<ItemAlias[]> {
    return (await this.aliasBook?.list('SUPPLY')) ?? [];
  }
}
