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
};

/** Leitura das vendas e do consumo interno por noite (implementada em `persistence/`). */
export interface ConsumptionSource {
  history(from: string, to: string): Promise<ConsumptionHistory>;
}
