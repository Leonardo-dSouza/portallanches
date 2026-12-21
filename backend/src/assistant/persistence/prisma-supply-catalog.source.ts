import { Inject, Injectable } from '@nestjs/common';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { DATABASE_CLIENT } from '../../prisma/prisma.service.js';
import type { SupplyCatalogReader, SupplyItem } from '../tools/tool-reads.js';

/**
 * Insumos do cadastro para a análise de nomes, com o nome da seção do estoque (a planilha de custos só traz o
 * id da seção).
 *
 * @example (await source.supplies())[0] // { id: 10, name: 'Pão de hambúrguer', category: 'Pães', active: true, countUnit: 'un' }
 */
@Injectable()
export class PrismaSupplyCatalogSource implements SupplyCatalogReader {
  constructor(@Inject(DATABASE_CLIENT) private readonly prisma: PrismaClient) {}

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
