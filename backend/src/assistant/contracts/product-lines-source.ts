// Linhas vendidas por produto (balcão/entrega e iFood) e a composição dos combos: o que a Análise não traz
// (ela deixa o iFood de fora e não abre os combos). Implementada em `persistence/`.

/** STORE = balcão e entrega (os da Análise); IFOOD fica à parte. */
export type SalesChannel = 'STORE' | 'IFOOD';

/** Um item de pedido não cancelado. */
export type ProductLine = {
  productId: number;
  quantity: number;
  unitPrice: string;
  /** Desconto da linha inteira (2026-12-30); ausente = nenhum. */
  discount?: string;
  channel: SalesChannel;
};

/** Combo e o que vai dentro dele (`product_bundle_items`), com o nome para o cartão. */
export type BundleRecipe = {
  id: number;
  name: string;
  items: { productId: number; quantity: number }[];
};

export interface ProductLinesSource {
  /** Só os produtos pedidos (os achados e os combos que os levam): o ano inteiro de itens pesa no note. */
  lines(
    from: string,
    to: string,
    productIds: readonly number[],
  ): Promise<ProductLine[]>;
  bundles(): Promise<BundleRecipe[]>;
}
