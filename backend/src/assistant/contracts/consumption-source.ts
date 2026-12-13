import type { MenuRecipe } from '../domain/recipe-book.js';

/** Uma linha gravada (`order_items` ou `staff_consumption_items`), com a noite dela. */
export type ConsumedLine = {
  businessDate: string;
  productId: number;
  quantity: number;
  removedSupplyIds: readonly number[];
};

/** Noites com expediente (algum pedido não cancelado) e as linhas vendidas ou consumidas nelas. */
export type ConsumptionHistory = {
  openNights: string[];
  lines: ConsumedLine[];
  /**
   * Composição de todos os produtos, inclusive os desativados (12/12: vinha da planilha de custos, só com os
   * ativos, e a venda antiga de uma promoção tirada do cardápio contava zero).
   */
  recipes: MenuRecipe[];
};

/** Leitura das vendas e do consumo interno por noite (implementada em `persistence/`). */
export interface ConsumptionSource {
  history(from: string, to: string): Promise<ConsumptionHistory>;
}
