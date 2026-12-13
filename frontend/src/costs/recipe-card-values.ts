import type {
  CostSheetView,
  RecipeItem,
  SupplyRecipe,
} from '../api/cost-types';
import { centsToMoney, moneyToCents } from '../api/money';
import { computeIngredientSubtotal } from './ingredient-items';

/** O que o cartão da ficha mostra do insumo produzido. */
export interface RecipeCardFacts {
  supplyName: string;
  countUnit: string | undefined;
  /** Em quantos lanches o insumo entra ("1 lanche", "3 lanches"). */
  usageText: string;
  /** Custo por unidade com o rascunho; null mostra "—". */
  unitCost: string | null;
  /** O custo gravado, só quando o rascunho o mudou: aparece riscado ao lado. */
  recordedUnitCost: string | null;
  isIncomplete: boolean;
}

function countProductUsages(
  products: CostSheetView['snapshot']['products'],
  supplyId: number,
): number {
  return products.filter((p) =>
    p.components.some((c) => c.supplyId === supplyId),
  ).length;
}

function usageTextOf(
  products: CostSheetView['snapshot']['products'],
  supplyId: number,
) {
  const usages = countProductUsages(products, supplyId);
  return usages === 1 ? '1 lanche' : `${usages} lanches`;
}

/** O custo com o rascunho e o gravado (este só quando o rascunho o mudou). */
function unitCostsOf(
  supplyId: number,
  view: CostSheetView,
  sheet: CostSheetView | null | undefined,
) {
  const byId = (s: { id: number }) => s.id === supplyId;
  const current = view.snapshot.supplies.find(byId)?.unitCost || null;
  const recorded = sheet?.snapshot.supplies.find(byId)?.unitCost || null;
  return {
    unitCost: current,
    recordedUnitCost: current && recorded !== current ? recorded : null,
  };
}

/**
 * Lê da planilha com o rascunho (`view`) e da gravada (`sheet`) o que o cartão da ficha mostra.
 *
 * @example recipeCardFacts(recipe, draftView, savedSheet).usageText // "1 lanche"
 */
export function recipeCardFacts(
  recipe: SupplyRecipe,
  view: CostSheetView,
  sheet: CostSheetView | null | undefined,
): RecipeCardFacts {
  const { supplyId } = recipe;
  const produced = view.snapshot.supplies.find((s) => s.id === supplyId);
  return {
    supplyName: produced?.name ?? `Insumo ${supplyId}`,
    countUnit: produced?.countUnit,
    usageText: usageTextOf(view.snapshot.products, supplyId),
    ...unitCostsOf(supplyId, view, sheet),
    isIncomplete: view.incompleteSupplyIds.includes(supplyId),
  };
}

/** "5.9900" → "5,99": o custo por unidade da ficha em duas casas, sem arredondar. */
export function formatTwoDecimals(val: string): string {
  const [intPart, decPart = '00'] = val.split('.');
  return `${intPart},${decPart.padEnd(2, '0').slice(0, 2)}`;
}

/**
 * Soma dos subtotais dos ingredientes (quantidade × custo por unidade); ingrediente sem custo
 * fica de fora.
 *
 * @example computeRecipeTotal([{ supplyId: 1, quantity: '1.5' }], supplies) // "59.85"
 */
export function computeRecipeTotal(
  items: RecipeItem[],
  supplies: CostSheetView['snapshot']['supplies'],
): string {
  const supplyMap = new Map(supplies.map((s) => [s.id, s]));
  let totalCents = 0;
  for (const item of items) {
    const supply = supplyMap.get(item.supplyId);
    const subtotal = computeIngredientSubtotal(
      item.quantity,
      supply?.unitCost ?? null,
    );
    if (subtotal) totalCents += moneyToCents(subtotal);
  }
  return centsToMoney(totalCents);
}
