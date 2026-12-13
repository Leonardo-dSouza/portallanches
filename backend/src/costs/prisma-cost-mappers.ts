// Conversão das linhas do Prisma para os tipos da área de Custos (saiu de prisma-cost.repository.ts
// em 2026-12-13).
import { normalizeDecimal } from '../common/quantity.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { CostHistoryRow } from './cost-repository.js';
import type {
  CostProduct,
  CostSupply,
  PricingCategory,
  SupplyRecipe,
} from './cost-types.js';

export type SupplyRow = Prisma.SupplyGetPayload<{
  include: { packages: true };
}>;

export type RecipeRow = Prisma.SupplyRecipeGetPayload<{
  include: { items: true };
}>;

export type ProductRow = Prisma.ProductGetPayload<{
  include: { components: true; bundleItems: true };
}>;

export type CategoryRow = Prisma.ProductCategoryGetPayload<
  Record<string, never>
>;

export type HistoryRow = Prisma.SupplyCostHistoryGetPayload<{
  include: {
    changeSet: { include: { createdBy: { select: { name: true } } } };
  };
}>;

/**
 * Converte uma linha de insumo do Prisma para o tipo CostSupply.
 *
 * @example toCostSupply(row)
 */
export function toCostSupply(row: SupplyRow): CostSupply {
  return {
    id: row.id,
    name: row.name,
    countUnit: row.countUnit,
    sectionId: row.sectionId,
    unitCost:
      row.unitCost === null
        ? null
        : normalizeDecimal(row.unitCost.toString(), 4),
    basePrice: row.basePrice === null ? null : row.basePrice.toFixed(2),
    baseQuantity:
      row.baseQuantity === null
        ? null
        : normalizeDecimal(row.baseQuantity.toString(), 3),
    baseLabel: row.baseLabel,
    packages: row.packages.map((p) => ({
      name: p.name,
      quantity:
        normalizeDecimal(p.quantity.toString(), 3) ?? p.quantity.toString(),
    })),
  };
}

/**
 * Converte uma linha de ficha técnica do Prisma para SupplyRecipe.
 *
 * @example toSupplyRecipe(row)
 */
export function toSupplyRecipe(row: RecipeRow): SupplyRecipe {
  return {
    supplyId: row.supplyId,
    yieldQuantity:
      normalizeDecimal(row.yieldQuantity.toString(), 3) ??
      row.yieldQuantity.toString(),
    items: row.items.map((item) => ({
      supplyId: item.supplyId,
      quantity:
        normalizeDecimal(item.quantity.toString(), 3) ??
        item.quantity.toString(),
    })),
  };
}

/**
 * Converte uma linha de produto do Prisma para CostProduct.
 *
 * @example toCostProduct(row)
 */
export function toCostProduct(row: ProductRow): CostProduct {
  return {
    id: row.id,
    name: row.name,
    categoryId: row.categoryId,
    menuNumber: row.menuNumber,
    salePrice: row.salePrice === null ? null : row.salePrice.toFixed(2),
    profitPercent:
      row.profitPercent === null
        ? null
        : normalizeDecimal(row.profitPercent.toString(), 2),
    components: row.components.map((c) => ({
      supplyId: c.supplyId,
      quantity:
        normalizeDecimal(c.quantity.toString(), 3) ?? c.quantity.toString(),
    })),
    bundleItems: row.bundleItems.map((b) => ({
      productId: b.itemProductId,
      quantity: b.quantity,
    })),
  };
}

/**
 * Converte uma categoria de precificação do Prisma para PricingCategory.
 *
 * @example toPricingCategory(row)
 */
export function toPricingCategory(row: CategoryRow): PricingCategory {
  return {
    id: row.id,
    name: row.name,
    sortOrder: row.sortOrder,
    fixedCostPercent:
      row.fixedCostPercent === null
        ? null
        : normalizeDecimal(row.fixedCostPercent.toString(), 2),
    profitPercent:
      row.profitPercent === null
        ? null
        : normalizeDecimal(row.profitPercent.toString(), 2),
  };
}

/**
 * Converte o registro de histórico de custo em linha formatada de apresentação.
 *
 * @example toCostHistoryRow(row)
 */
export function toCostHistoryRow(row: HistoryRow): CostHistoryRow {
  return {
    createdAt: row.changeSet.createdAt.toISOString(),
    userName: row.changeSet.createdBy.name,
    oldUnitCost:
      row.oldUnitCost === null
        ? null
        : normalizeDecimal(row.oldUnitCost.toString(), 4),
    newUnitCost:
      row.newUnitCost === null
        ? null
        : normalizeDecimal(row.newUnitCost.toString(), 4),
    oldBasePrice:
      row.oldBasePrice === null ? null : row.oldBasePrice.toFixed(2),
    newBasePrice:
      row.newBasePrice === null ? null : row.newBasePrice.toFixed(2),
    baseQuantity:
      row.baseQuantity === null
        ? null
        : normalizeDecimal(row.baseQuantity.toString(), 3),
    baseLabel: row.baseLabel,
  };
}
