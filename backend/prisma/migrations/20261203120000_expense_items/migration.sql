-- Itens digitados em gastos sem nota e vínculo com os lotes de estoque (decisão de 2026-12-02).
-- CreateTable
CREATE TABLE "expense_items" (
    "id" SERIAL NOT NULL,
    "expense_id" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,
    "supply_id" INTEGER NOT NULL,
    "typed_amount" DECIMAL(10,3) NOT NULL,
    "package_name" TEXT,
    "quantity" DECIMAL(10,3) NOT NULL,
    "amount" DECIMAL(10,2),
    "expires_on" DATE,
    "enter_stock" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "expense_items_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "stock_lots" ADD COLUMN "expense_item_id" INTEGER;

-- CreateIndex
CREATE UNIQUE INDEX "expense_items_expense_id_position_key" ON "expense_items"("expense_id", "position");

-- CreateIndex
CREATE INDEX "expense_items_supply_id_idx" ON "expense_items"("supply_id");

-- CreateIndex
CREATE INDEX "stock_lots_expense_item_id_idx" ON "stock_lots"("expense_item_id");

-- AddForeignKey
ALTER TABLE "expense_items" ADD CONSTRAINT "expense_items_expense_id_fkey" FOREIGN KEY ("expense_id") REFERENCES "expenses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expense_items" ADD CONSTRAINT "expense_items_supply_id_fkey" FOREIGN KEY ("supply_id") REFERENCES "supplies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_lots" ADD CONSTRAINT "stock_lots_expense_item_id_fkey" FOREIGN KEY ("expense_item_id") REFERENCES "expense_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;
