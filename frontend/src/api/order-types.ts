import type { Money } from './types';

/** Como o desconto é dado (card 23, 2026-12-30); `COST` só existe no item. */
export type DiscountKind = 'CLOSE_AT' | 'PERCENT' | 'COST' | 'GIFT';

/** Um desconto gravado, já em reais. */
export interface GivenDiscount {
  kind: DiscountKind;
  amount: Money;
}

/** O desconto escolhido agora: valor final, porcentagem ou preço por unidade; sem valor no brinde. */
export interface DiscountChoiceInput {
  kind: DiscountKind;
  value?: string;
}

/** Os descontos do pedido: a soma, o dado no pedido todo e o motivo. */
export interface OrderDiscount {
  total: Money;
  own: GivenDiscount | null;
  reason: string | null;
}

/** O último valor pago por um produto revendido, para o preço de custo. */
export interface ProductCost {
  productId: number;
  unitCost: Money;
  /** ISO. */
  purchasedAt: string;
}

/** Resposta da liberação do gerente: vale para todos os descontos da comanda aberta. */
export interface DiscountRelease {
  releaseId: string;
  expiresAt: string;
  costs: ProductCost[];
}

export interface DiscountReleaseInput {
  productIds: number[];
  releaseId?: string;
  managerPassword?: string;
}

/**
 * Linha de um pedido gravado: cópias do cardápio e o preço da época do lançamento. O CMV da época
 * fica no servidor (2026-10-25: custo não sai pela API do pedido).
 */
export interface OrderItemLine {
  productId: number;
  productName: string;
  menuNumber: number | null;
  categoryName: string;
  quantity: number;
  unitPrice: Money;
  /** Desconto da linha inteira, com a parte dela no do pedido; ausente = nenhum. */
  discount?: Money;
}

/** Ingrediente tirado do lanche, com o nome da época. */
export interface OrderRemoval {
  supplyId: number;
  supplyName: string;
}

/**
 * Item do pedido com a observação, os adicionais (pedido do usuário, 2026-10-09) e as retiradas
 * (2026-10-30). O `quantity` do adicional é o total (por unidade × a do item).
 */
export interface OrderItem extends OrderItemLine {
  note: string | null;
  /** O pão do artesanal (2026-11-08); null no item sem escolha e nos gravados antes. */
  choice: OrderItemLine | null;
  addons: OrderItemLine[];
  removals: OrderRemoval[];
  /** O desconto próprio do item (com o pão e os adicionais); ausente = nenhum. */
  lineDiscount?: GivenDiscount;
}

/** Adicional pedido, com a quantidade por unidade do item. */
export interface OrderAddonInput {
  productId: number;
  quantity: number;
}

export interface OrderItemInput {
  productId: number;
  quantity: number;
  /** Texto livre para a comanda ("sem tomate"); omitido = sem observação. */
  note?: string;
  /** O pão escolhido (escolha obrigatória da categoria, 2026-11-08); omitido = sem escolha. */
  choiceProductId?: number;
  addons?: OrderAddonInput[];
  /** Ingredientes tirados do lanche: saem da baixa e do CMV, o preço fica igual. */
  removedSupplyIds?: number[];
  /** Ausente mantém o salvo, null tira, a escolha troca. */
  discount?: DiscountChoiceInput | null;
  /** A posição (de 1) no pedido salvo da linha que mantém o desconto: diz qual é o dela. */
  savedLine?: number;
}
