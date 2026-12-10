import type { SaleBundleItem, SaleMenuItem } from '../api/types';
import { bundleLines } from '../catalog/bundle-form-values';
import { addonLabel } from './item-tree';

/** O combo aberto em duas partes: o lanche com os adicionais dele e o resto (a bebida). */
export interface ComboParts {
  main: SaleBundleItem[];
  rest: SaleBundleItem[];
}

/** Os itens do combo na ordem da comanda: o lanche, os adicionais dele, o resto. */
function comboContentsOf(
  menu: SaleMenuItem[],
  productId: number,
): SaleBundleItem[] {
  const combo = menu.find((item) => item.id === productId);
  return combo ? bundleLines(combo.bundleItems) : [];
}

/**
 * O combo aberto em duas partes (2026-12-10): o pão, o adicional pago e a retirada do pedido são
 * do lanche e saem entre elas; depois da bebida, o "+ Hambúrguer 56g" parecia do Guaraná. O
 * pedido grava só o combo: a composição vem do cardápio do dia (comanda impressa, 2026-11-21).
 * Item que não é combo ou combo fora do cardápio do dia: as duas partes vazias.
 *
 * @example comboPartsOf(day.menu, row.productId).rest[0].name // 'Guaraná Antarctica Lata 350ml'
 */
export function comboPartsOf(
  menu: SaleMenuItem[],
  productId: number,
): ComboParts {
  const items = comboContentsOf(menu, productId);
  // `bundleLines` põe o lanche e os adicionais dele na frente: o resto começa no próximo item.
  const restStart = items.findIndex((item, index) => index > 0 && !item.addon);
  if (restStart < 0) return { main: items, rest: [] };
  return { main: items.slice(0, restStart), rest: items.slice(restStart) };
}

/**
 * Item do combo no pop-up do pedido (2026-12-10): "1× X Bacon Salada"; o adicional sai como os
 * outros adicionais ("+ Cheddar Fatia"), só que sem preço, porque está no valor do combo.
 *
 * @example comboContentLabel({ name: 'Add Cheddar Fatia', quantity: 1, addon: true }) // '+ Cheddar Fatia'
 */
export function comboContentLabel(item: SaleBundleItem): string {
  if (item.addon) return addonLabel(item.name, item.quantity);
  return `${item.quantity}× ${item.name}`;
}
