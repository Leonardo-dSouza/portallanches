/** A posição de um cartão dentro da coluna que rola, em px. */
export interface CardSpot {
  top: number;
  height: number;
  late: boolean;
}

export interface HiddenOrders {
  above: number;
  below: number;
  /** Quantos dos de cima estão atrasados: a faixa fica vermelha. */
  lateAbove: number;
}

export const NO_HIDDEN_ORDERS: HiddenOrders = {
  above: 0,
  below: 0,
  lateAbove: 0,
};

/** Quanto do alto do cartão pode sumir antes de o tempo deixar de se ler. */
const READABLE_CUT = 12;

/**
 * Os cartões fora da vista. Em cima, conta assim que a faixa com o tempo some (é ela que diz que
 * está atrasado); embaixo, só quando mais da metade não aparece: cortado no meio, já se vê que há mais.
 *
 * @example hiddenOrders(spots, { top: column.scrollTop, height: column.clientHeight }).lateAbove // 1
 */
export function hiddenOrders(
  cards: readonly CardSpot[],
  view: { top: number; height: number },
): HiddenOrders {
  const above = cards.filter((card) => card.top + READABLE_CUT < view.top);
  const below = cards.filter(
    (card) => card.top + card.height / 2 > view.top + view.height,
  );
  return {
    above: above.length,
    below: below.length,
    lateAbove: above.filter((card) => card.late).length,
  };
}
