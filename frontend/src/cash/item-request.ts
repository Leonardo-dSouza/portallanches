import type { OrderItemInput } from '../api/types';
import { discountField } from './discount-request';
import { mergeIdenticalLines } from './line-merge';
import type { DraftLine } from './order-lines';

/** A comanda (pedido ou consumo) sem nenhuma linha não salva: o que dizer ao caixa. */
export const NO_ITEMS_ERROR =
  'Lance pelo menos um item: o número do lanche (9, 9. artesanal) ou parte do nome';

function toItemInput(line: DraftLine, savedDiscount: boolean): OrderItemInput {
  const { productId, quantity, note } = line;
  const addons = line.addons.map((a) => ({
    productId: a.productId,
    quantity: a.quantity,
  }));
  const removedSupplyIds = line.removals.map((removal) => removal.supplyId);
  return {
    productId,
    quantity,
    ...(note && { note }),
    ...(line.choice && { choiceProductId: line.choice.productId }),
    ...(addons.length > 0 && { addons }),
    ...(removedSupplyIds.length > 0 && { removedSupplyIds }),
    ...discountField(line.discount, savedDiscount),
    ...(line.discount?.from === 'saved' && { savedLine: line.savedId }),
  };
}

/**
 * Itens do corpo do pedido (e do consumo interno): só as linhas idênticas se juntam, e cada
 * uma vai com o produto, a quantidade, a observação, o pão, os adicionais e as retiradas (o preço vem
 * da API). `savedDiscount`: o pedido em edição já tinha desconto, e a linha sem ele diz isso.
 *
 * @example itemsRequestOf(lines) // [{ productId: 1, quantity: 2 }]
 */
export function itemsRequestOf(
  lines: DraftLine[],
  savedDiscount = false,
): OrderItemInput[] {
  return mergeIdenticalLines(lines).map((line) =>
    toItemInput(line, savedDiscount),
  );
}
