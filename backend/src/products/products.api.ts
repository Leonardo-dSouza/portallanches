// Contrato público dos produtos (Bloco 6 da refatoração, 2026-12-14): o que outro módulo pode usar daqui.
// Preço e ativo de um produto só mudam pelo histórico datado; Custos e Insumos gravam pela porta abaixo, na
// transação deles, e o ProductsModule a liga ao adaptador Prisma.
import type { Prisma } from '../generated/prisma/client.js';
import type { ProductChange } from './product-change.js';

export const PRODUCT_CHANGE_WRITER = Symbol('PRODUCT_CHANGE_WRITER');

/** Troca de preço e/ou ativo de um produto que já existe, guardando o preço que deixa de valer. */
export interface ProductChangeWriter {
  change(
    tx: Prisma.TransactionClient,
    productId: number,
    change: ProductChange,
    today: string,
  ): Promise<void>;
}
