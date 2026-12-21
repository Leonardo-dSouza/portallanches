import { Inject, Injectable } from '@nestjs/common';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { DATABASE_CLIENT } from '../../prisma/prisma.service.js';
import type { ItemAlias } from '../domain/item-search.js';
import type {
  AliasReader,
  SupplyCatalogReader,
  SupplyItem,
} from '../tools/tool-reads.js';
import { ALIAS_REPOSITORY } from './alias-repository.js';

/**
 * Insumos do cadastro para a análise de nomes, com o nome da seção do estoque (a planilha de custos só traz o
 * id da seção).
 *
 * @example (await source.supplies())[0] // { id: 10, name: 'Pão de hambúrguer', category: 'Pães', active: true, countUnit: 'un' }
 */
@Injectable()
export class PrismaSupplyCatalogSource implements SupplyCatalogReader {
  constructor(
    @Inject(DATABASE_CLIENT) private readonly prisma: PrismaClient,
    @Inject(ALIAS_REPOSITORY) private readonly aliasBook: AliasReader,
  ) {}

  /** Apelidos de insumo que o dono ensinou (camada 0 da análise de nomes). */
  aliases(): Promise<ItemAlias[]> {
    return this.aliasBook.list('SUPPLY');
  }

  async supplies(): Promise<SupplyItem[]> {
    // Sem filtro de ativo: insumo desativado ainda tem compras e consumo no período (aparece marcado).
    const rows = await this.prisma.supply.findMany({
      select: {
        id: true,
        name: true,
        countUnit: true,
        active: true,
        section: { select: { name: true } },
      },
    });
    return rows.map(({ id, name, countUnit, active, section }) => ({
      id,
      name,
      category: section?.name ?? '',
      active,
      countUnit,
    }));
  }
}
