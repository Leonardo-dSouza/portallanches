import type { SaleBundleItem, SaleMenuItem } from '../api/types';
import { bundleLines } from '../catalog/bundle-form-values';
import { addonLabel } from './item-tree';

/**
 * Os itens do combo na ordem da comanda (o lanche, os adicionais dele, o resto). O pedido grava
 * só o combo: a composição vem do cardápio do dia, como na comanda impressa (2026-11-21).
 * Item que não é combo ou combo fora do cardápio do dia: nada.
 *
 * @example comboContentsOf(day.menu, row.productId)[0].name // 'X Bacon Salada'
 */
export function comboContentsOf(
  menu: SaleMenuItem[],
  productId: number,
): SaleBundleItem[] {
  const combo = menu.find((item) => item.id === productId);
  return combo ? bundleLines(combo.bundleItems) : [];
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
