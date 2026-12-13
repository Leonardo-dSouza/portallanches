import { formatCents, toCents } from '../common/money.js';
import { expandBundle } from '../products/bundle.js';
import {
  cmvPercent,
  computeCmv,
  type CostedComponent,
} from '../products/cmv.js';
import type {
  CostImpact,
  CostProduct,
  CostSnapshot,
  CostSupply,
  PricingCategory,
  ProductCostView,
  ProductImpact,
  SupplyCostChange,
} from './cost-types.js';
import {
  ifoodPvFor,
  marginPercent,
  profitFor,
  pvFor,
  targetStatusFor,
  type TargetStatus,
} from './pricing.js';

interface ComponentWithSupply extends CostedComponent {
  supplyId: number;
}

/**
 * Informa se o custo de um insumo está completo (não nulo e com insumos da ficha completos).
 *
 * @example isSupplyCostComplete(10, snapshot) // true
 */
export function isSupplyCostComplete(
  supplyId: number,
  snapshot: CostSnapshot,
): boolean {
  const supply = snapshot.supplies.find((s) => s.id === supplyId);
  if (!supply || supply.unitCost === null) return false;
  const recipe = snapshot.recipes.find((r) => r.supplyId === supplyId);
  if (!recipe) return true;
  if (recipe.items.length === 0) return false;
  const suppliesById = new Map(snapshot.supplies.map((s) => [s.id, s]));
  return recipe.items.every(
    (item) => (suppliesById.get(item.supplyId)?.unitCost ?? null) !== null,
  );
}

/** Expande os componentes de itens agrupados em um produto combo. */
function expandBundleComponents(
  product: CostProduct,
  productsById: Map<number, CostProduct>,
  suppliesById: Map<number, CostSupply>,
): ComponentWithSupply[] {
  const bundleCosts = product.bundleItems.map((item) => {
    const sub = productsById.get(item.productId);
    const subComponents = sub
      ? sub.components.map((c) => ({
          supplyId: c.supplyId,
          quantity: c.quantity,
          unitCost: suppliesById.get(c.supplyId)?.unitCost ?? null,
        }))
      : [];
    return { quantity: item.quantity, components: subComponents };
  });
  return expandBundle(bundleCosts);
}

/** Obtém os componentes custeados de um produto direto ou expandido de combo. */
function costedComponentsOf(
  product: CostProduct,
  productsById: Map<number, CostProduct>,
  suppliesById: Map<number, CostSupply>,
): ComponentWithSupply[] {
  if (product.bundleItems.length > 0) {
    return expandBundleComponents(product, productsById, suppliesById);
  }
  return product.components.map((c) => ({
    supplyId: c.supplyId,
    quantity: c.quantity,
    unitCost: suppliesById.get(c.supplyId)?.unitCost ?? null,
  }));
}

interface ProductPricing {
  pv: string | null;
  ifoodPv: string | null;
  profit: string | null;
  marginPercent: string | null;
  targetStatus: TargetStatus | null;
}

/** Percentuais que formam o PV de um lanche: custo fixo da categoria e a meta efetiva. */
interface PricingTarget {
  fixedCostPercent: string;
  profitPercent: string;
}

/**
 * Meta efetiva: a própria do lanche ou a da categoria; null quando a categoria não tem os % do PV.
 *
 * @example pricingTargetOf({ profitPercent: '10' }, { fixedCostPercent: '41.07', profitPercent: '16' }) // { fixedCostPercent: '41.07', profitPercent: '10' }
 */
function pricingTargetOf(
  product: CostProduct,
  category: PricingCategory | undefined,
): PricingTarget | null {
  const fixed = category?.fixedCostPercent ?? null;
  const categoryProfit = category?.profitPercent ?? null;
  if (fixed === null || categoryProfit === null) return null;
  const profit = product.profitPercent ?? categoryProfit;
  return { fixedCostPercent: fixed, profitPercent: profit };
}

/** PV do balcão pela meta do lanche e PV do iFood. */
function suggestedPricesOf(
  cmv: string,
  target: PricingTarget,
  snapshot: CostSnapshot,
): Pick<ProductPricing, 'pv' | 'ifoodPv'> {
  const fixed = target.fixedCostPercent;
  return {
    pv: pvFor(cmv, fixed, target.profitPercent),
    // O iFood tem a margem própria (configuração), não a meta do lanche, como na planilha.
    ifoodPv: ifoodPvFor(
      cmv,
      fixed,
      snapshot.ifood.profitPercent,
      snapshot.ifood.commissionPercent,
    ),
  };
}

/** Calcula margens e preços sugeridos com a meta efetiva do lanche. */
function calculateTargetPricing(
  product: CostProduct,
  cmv: string,
  target: PricingTarget,
  snapshot: CostSnapshot,
): ProductPricing {
  const { fixedCostPercent: fixed, profitPercent } = target;
  const prices = suggestedPricesOf(cmv, target, snapshot);
  const price = product.salePrice;
  if (price === null)
    return { ...prices, profit: null, marginPercent: null, targetStatus: null };
  const profit = profitFor(price, cmv, fixed);
  return {
    ...prices,
    profit,
    marginPercent: marginPercent(profit, price),
    targetStatus: targetStatusFor(price, cmv, fixed, profitPercent),
  };
}

/** Calcula lucro direto e margem para categoria sem percentuais configurados. */
function calculateSimplePricing(
  product: CostProduct,
  cmv: string,
): ProductPricing {
  const empty = { pv: null, ifoodPv: null, targetStatus: null };
  if (product.salePrice === null)
    return { ...empty, profit: null, marginPercent: null };
  const profit = formatCents(toCents(product.salePrice) - toCents(cmv));
  return {
    ...empty,
    profit,
    marginPercent: marginPercent(profit, product.salePrice),
  };
}

/** Snapshot e índices por id que a visão de cada produto consulta. */
interface CostLookups {
  snapshot: CostSnapshot;
  productsById: Map<number, CostProduct>;
  suppliesById: Map<number, CostSupply>;
  categoriesById: Map<number, PricingCategory>;
}

/** CMV do produto e se todos os custos dele estão completos. */
function cmvOf(
  product: CostProduct,
  lookups: CostLookups,
): { cmv: string; cmvComplete: boolean } {
  const components = costedComponentsOf(
    product,
    lookups.productsById,
    lookups.suppliesById,
  );
  const { cmv, complete } = computeCmv(components);
  const allComplete = components.every((c) =>
    isSupplyCostComplete(c.supplyId, lookups.snapshot),
  );
  return { cmv, cmvComplete: complete && allComplete };
}

/** Meta efetiva e precificação: pela meta quando a categoria tem os % do PV, senão a simples. */
function pricingOf(
  product: CostProduct,
  cmv: string,
  lookups: CostLookups,
): { target: PricingTarget | null; pricing: ProductPricing } {
  const category = lookups.categoriesById.get(product.categoryId);
  const target = pricingTargetOf(product, category);
  const pricing = target
    ? calculateTargetPricing(product, cmv, target, lookups.snapshot)
    : calculateSimplePricing(product, cmv);
  return { target, pricing };
}

/** Monta a visão de custos, CMV e precificação para um produto individual. */
function buildProductCostView(
  product: CostProduct,
  lookups: CostLookups,
): ProductCostView {
  const { cmv, cmvComplete } = cmvOf(product, lookups);
  const { target, pricing } = pricingOf(product, cmv, lookups);
  return {
    id: product.id,
    name: product.name,
    categoryId: product.categoryId,
    menuNumber: product.menuNumber,
    salePrice: product.salePrice,
    cmv,
    cmvComplete,
    cmvPercent: cmvPercent(cmv, product.salePrice),
    ...pricing,
    profitTarget: target?.profitPercent ?? null,
    ownProfitTarget: target !== null && product.profitPercent !== null,
    belowTarget: pricing.targetStatus === 'below',
  };
}

/**
 * Gera as visões de custos e precificação de todos os produtos na ordem do snapshot.
 *
 * @example productCostViews(snapshot)
 */
export function productCostViews(snapshot: CostSnapshot): ProductCostView[] {
  const lookups: CostLookups = {
    snapshot,
    productsById: new Map(snapshot.products.map((p) => [p.id, p])),
    suppliesById: new Map(snapshot.supplies.map((s) => [s.id, s])),
    categoriesById: new Map(snapshot.categories.map((c) => [c.id, c])),
  };
  return snapshot.products.map((product) =>
    buildProductCostView(product, lookups),
  );
}

/** Campos comparados para dizer se a visão do produto mudou. */
const COMPARED_VIEW_FIELDS = [
  'name',
  'categoryId',
  'menuNumber',
  'salePrice',
  'cmv',
  'cmvComplete',
  'cmvPercent',
  'pv',
  'ifoodPv',
  'profit',
  'marginPercent',
  'profitTarget',
  'targetStatus',
] as const satisfies readonly (keyof ProductCostView)[];

/** Verifica se qualquer campo da visão do produto sofreu alteração. */
function isProductViewChanged(
  before: ProductCostView,
  after: ProductCostView,
): boolean {
  return COMPARED_VIEW_FIELDS.some((field) => before[field] !== after[field]);
}

/** Identifica os insumos cujo custo unitário foi alterado. */
function findSupplyCostChanges(
  before: CostSnapshot,
  after: CostSnapshot,
): SupplyCostChange[] {
  const beforeSuppliesById = new Map(before.supplies.map((s) => [s.id, s]));
  const changes: SupplyCostChange[] = [];
  for (const afterSupply of after.supplies) {
    const beforeSupply = beforeSuppliesById.get(afterSupply.id);
    const beforeCost = beforeSupply?.unitCost ?? null;
    if (beforeCost !== afterSupply.unitCost) {
      changes.push({
        supplyId: afterSupply.id,
        name: afterSupply.name,
        before: beforeCost,
        after: afterSupply.unitCost,
      });
    }
  }
  return changes;
}

/** Compara as visões de produtos antes e depois para detectar alterações e transições de meta. */
function findProductImpacts(
  beforeViews: ProductCostView[],
  afterViews: ProductCostView[],
): { products: ProductImpact[]; becameBelowTarget: number } {
  const beforeMap = new Map(beforeViews.map((v) => [v.id, v]));
  const products: ProductImpact[] = [];
  let becameBelowTarget = 0;
  for (const afterView of afterViews) {
    const beforeView = beforeMap.get(afterView.id);
    if (!beforeView) continue;
    if (isProductViewChanged(beforeView, afterView)) {
      products.push({ before: beforeView, after: afterView });
    }
    if (!beforeView.belowTarget && afterView.belowTarget) {
      becameBelowTarget += 1;
    }
  }
  return { products, becameBelowTarget };
}

/**
 * Calcula o impacto comparativo de custos e produtos antes e depois de alterações.
 *
 * @example costImpact(beforeSnapshot, afterSnapshot)
 */
export function costImpact(
  before: CostSnapshot,
  after: CostSnapshot,
): CostImpact {
  const supplies = findSupplyCostChanges(before, after);
  const beforeViews = productCostViews(before);
  const afterViews = productCostViews(after);
  const { products, becameBelowTarget } = findProductImpacts(
    beforeViews,
    afterViews,
  );
  return { supplies, products, becameBelowTarget };
}
