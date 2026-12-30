-- Desconto, preço de custo e brinde no pedido (card 23, 2026-12-30).
-- Só aditiva: pedidos antigos ficam com desconto 0 e a imagem anterior ignora as colunas novas.
-- CreateEnum
CREATE TYPE "DiscountKind" AS ENUM ('CLOSE_AT', 'PERCENT', 'COST', 'GIFT');

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "discount" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "discount_kind" "DiscountKind",
ADD COLUMN     "discount_reason" VARCHAR(200),
ADD COLUMN     "own_discount" DECIMAL(10,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "order_items" ADD COLUMN     "discount" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "discount_kind" "DiscountKind",
ADD COLUMN     "own_discount" DECIMAL(10,2) NOT NULL DEFAULT 0;

-- O desconto da linha nunca passa do valor dela: nenhum item sai com preço negativo.
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_discount_check" CHECK ("discount" BETWEEN 0 AND "quantity" * "unit_price");
-- O desconto próprio fica na linha principal e sempre com o tipo.
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_own_discount_check" CHECK ("own_discount" >= 0 AND ("own_discount" > 0) = ("discount_kind" IS NOT NULL) AND ("parent_item_id" IS NULL OR "own_discount" = 0));
-- A parte dada no pedido todo cabe na soma; preço de custo é só de item.
ALTER TABLE "orders" ADD CONSTRAINT "orders_discount_check" CHECK ("own_discount" >= 0 AND "discount" >= "own_discount" AND ("own_discount" > 0) = ("discount_kind" IS NOT NULL) AND ("discount_kind" IS NULL OR "discount_kind" <> 'COST'));
