// Contrato público das compras (card 23, 2026-12-30): o que outro módulo pode ler daqui.

export const LAST_PAID_PRICES = Symbol('LAST_PAID_PRICES');

/** Quanto se pagou por unidade de contagem do insumo e quando (já com o desconto da nota). */
export interface LastPaidPrice {
  /** Pode ter mais de 2 casas: é o valor da embalagem dividido pelas unidades. */
  paidPerUnit: string;
  /** Instante da compra (ISO). */
  purchasedAt: string;
}

/** A compra mais nova de cada insumo pedido; insumo sem compra não entra no mapa. É custo: só admin. */
export interface LastPaidPriceReader {
  lastPaid(supplyIds: number[]): Promise<Map<number, LastPaidPrice>>;
}
