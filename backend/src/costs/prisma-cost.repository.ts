import { Inject, Injectable } from '@nestjs/common';
import { PrismaClient } from '../generated/prisma/client.js';
import { DATABASE_CLIENT } from '../prisma/prisma.service.js';
import {
  PRODUCT_CHANGE_WRITER,
  type ProductChangeWriter,
} from '../products/products.api.js';
import type {
  CostApplyInput,
  CostHistoryRow,
  CostRepository,
} from './cost-repository.js';
import type { CostSnapshot } from './cost-types.js';
import {
  toCostHistoryRow,
  toCostProduct,
  toCostSupply,
  toPricingCategory,
  toSupplyRecipe,
} from './prisma-cost-mappers.js';
import {
  findCostProducts,
  findCostRecipes,
  findCostSupplies,
  findIfoodPricing,
  findLastChangeSetId,
  findPricingCategories,
} from './prisma-cost-queries.js';
import { applyCostChanges } from './prisma-cost-writes.js';

/**
 * Repositório Prisma da área de Custos. Persiste todas as alterações em transação única
 * protegida por pg_advisory_xact_lock para evitar conflitos concorrentes.
 */
@Injectable()
export class PrismaCostRepository implements CostRepository {
  constructor(
    @Inject(DATABASE_CLIENT) private readonly prisma: PrismaClient,
    @Inject(PRODUCT_CHANGE_WRITER)
    private readonly products: ProductChangeWriter,
  ) {}

  async loadSnapshot(): Promise<CostSnapshot> {
    const db = this.prisma;
    const [supplies, recipes, products, categories, ifood, lastChangeSetId] =
      await Promise.all([
        findCostSupplies(db),
        findCostRecipes(db),
        findCostProducts(db),
        findPricingCategories(db),
        findIfoodPricing(db),
        findLastChangeSetId(db),
      ]);
    return {
      supplies: supplies.map(toCostSupply),
      recipes: recipes.map(toSupplyRecipe),
      products: products.map(toCostProduct),
      categories: categories.map(toPricingCategory),
      ifood,
      lastChangeSetId,
    };
  }

  async apply(input: CostApplyInput): Promise<number> {
    return this.prisma.$transaction((tx) =>
      applyCostChanges(tx, input, this.products),
    );
  }

  async history(supplyId: number): Promise<CostHistoryRow[]> {
    const rows = await this.prisma.supplyCostHistory.findMany({
      where: { supplyId },
      include: {
        changeSet: {
          include: {
            createdBy: { select: { name: true } },
          },
        },
      },
      orderBy: [{ id: 'desc' }],
    });
    return rows.map(toCostHistoryRow);
  }
}
