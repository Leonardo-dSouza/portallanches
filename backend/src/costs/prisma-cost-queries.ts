// Consultas do retrato da área de Custos (saiu de PrismaCostRepository.loadSnapshot em 2026-12-13).
import type { Prisma } from '../generated/prisma/client.js';
import {
  IFOOD_COMMISSION_PERCENT_KEY,
  IFOOD_PROFIT_PERCENT_KEY,
  readIfoodSettings,
} from '../settings/ifood-settings.js';
import type { CostSnapshot } from './cost-types.js';
import type {
  CategoryRow,
  ProductRow,
  RecipeRow,
  SupplyRow,
} from './prisma-cost-mappers.js';

type CostDb = Prisma.TransactionClient;

/** Insumos ativos e os inativos que ainda aparecem em produto ativo ou em ficha. */
export function findCostSupplies(db: CostDb): Promise<SupplyRow[]> {
  return db.supply.findMany({
    where: {
      OR: [
        { active: true },
        { components: { some: { product: { active: true } } } },
        { recipe: { isNot: null } },
        { recipeItems: { some: {} } },
      ],
    },
    include: { packages: { orderBy: { name: 'asc' } } },
    orderBy: [{ id: 'asc' }],
  });
}

export function findCostRecipes(db: CostDb): Promise<RecipeRow[]> {
  return db.supplyRecipe.findMany({
    include: { items: { orderBy: { id: 'asc' } } },
    orderBy: [{ id: 'asc' }],
  });
}

/** Produtos ativos na ordem do cardápio. */
export function findCostProducts(db: CostDb): Promise<ProductRow[]> {
  return db.product.findMany({
    where: { active: true },
    include: {
      components: { orderBy: { id: 'asc' } },
      bundleItems: { orderBy: { id: 'asc' } },
    },
    orderBy: [
      { category: { sortOrder: 'asc' } },
      { menuNumber: { sort: 'asc', nulls: 'last' } },
      { name: 'asc' },
    ],
  });
}

export function findPricingCategories(db: CostDb): Promise<CategoryRow[]> {
  return db.productCategory.findMany({
    where: { active: true },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
  });
}

/** Lucro e comissão do iFood guardados nas configurações. */
export async function findIfoodPricing(
  db: CostDb,
): Promise<CostSnapshot['ifood']> {
  const settings = await db.appSetting.findMany({
    where: {
      key: { in: [IFOOD_PROFIT_PERCENT_KEY, IFOOD_COMMISSION_PERCENT_KEY] },
    },
  });
  const settingsMap = new Map(settings.map((s) => [s.key, s.value]));
  return readIfoodSettings(
    settingsMap.get(IFOOD_PROFIT_PERCENT_KEY) ?? null,
    settingsMap.get(IFOOD_COMMISSION_PERCENT_KEY) ?? null,
  );
}

/** Id do último lote salvo (null antes do primeiro). */
export async function findLastChangeSetId(db: CostDb): Promise<number | null> {
  const lastSet = await db.costChangeSet.findFirst({
    orderBy: { id: 'desc' },
    select: { id: true },
  });
  return lastSet?.id ?? null;
}
