import { Inject, Injectable } from '@nestjs/common';
import type { SupplyFinder } from './assistant.api.js';
import { supplyChoice } from './domain/supply-choice.js';
import { PrismaSupplyCatalogSource } from './persistence/prisma-supply-catalog.source.js';
import type { SupplyCatalogReader } from './tools/tool-reads.js';

/** Análise de nomes de insumo para outro canal, com os apelidos que o dono ensinou ao assistente. */
@Injectable()
export class SupplyFinderService implements SupplyFinder {
  constructor(
    @Inject(PrismaSupplyCatalogSource)
    private readonly catalog: SupplyCatalogReader,
  ) {}

  /**
   * @example await finder.find('coca 2L', [{ id: 7 }, { id: 8 }]) // { chosen: 7, options: [7] }
   */
  async find(
    text: string,
    among: readonly { id: number }[],
  ): Promise<{ chosen: number | null; options: number[] }> {
    const [supplies, aliases] = await Promise.all([
      this.catalog.supplies(),
      this.catalog.aliases(),
    ]);
    const order = among.map(({ id }) => id);
    const wanted = supplies.filter(
      ({ id, active }) => active && order.includes(id),
    );
    const { chosen, options } = supplyChoice(text, wanted, aliases);
    return { chosen, options: order.filter((id) => options.includes(id)) };
  }
}
