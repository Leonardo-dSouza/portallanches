import type { CostSheetView, CostSupply } from '../api/cost-types';
import { currentChoice, type BasePriceChoice } from './base-price-values';

/**
 * Embalagem em uso: a escolhida agora, a do rascunho ou a gravada, nessa ordem.
 *
 * @example activeChoiceOf(undefined, undefined, acem) // { label: 'kg', quantity: '1' }
 */
export function activeChoiceOf(
  selected: BasePriceChoice | undefined,
  draftChange: { baseLabel: string | null; baseQuantity: string } | undefined,
  supply: CostSupply,
): BasePriceChoice {
  if (selected) return selected;
  if (draftChange) {
    return {
      label: draftChange.baseLabel,
      quantity: draftChange.baseQuantity,
    };
  }
  return currentChoice(supply);
}

/**
 * Nomes do que leva o insumo: os lanches e, para insumo de ficha, as fichas de produção.
 *
 * @example usageNamesOf(1, view) // ['X Salada', 'Ficha: Hambúrguer artesanal carne']
 */
export function usageNamesOf(supplyId: number, view: CostSheetView): string[] {
  const products = view.snapshot.products
    .filter((p) => p.components.some((c) => c.supplyId === supplyId))
    .map((p) => p.name);
  const recipes = view.snapshot.recipes
    .filter((r) => r.items.some((i) => i.supplyId === supplyId))
    .map((r) => view.snapshot.supplies.find((s) => s.id === r.supplyId)?.name)
    .filter((name): name is string => name !== undefined)
    .map((name) => `Ficha: ${name}`);
  // O mesmo lanche pode estar em duas categorias (Tradicional e Promoção): o nome sai uma vez.
  return [...new Set([...products, ...recipes])];
}
