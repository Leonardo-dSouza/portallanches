-- "Não ligar" lembrado por loja e código (bot, 2026-12-30): o item não volta a ser oferecido para ligação.
-- Só aditiva: a imagem anterior ignora a tabela.
-- CreateTable
CREATE TABLE "vendor_item_skips" (
    "id" SERIAL NOT NULL,
    "vendor_id" INTEGER NOT NULL,
    "code" TEXT NOT NULL,
    "created_by_id" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vendor_item_skips_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "vendor_item_skips_vendor_id_code_key" ON "vendor_item_skips"("vendor_id", "code");

-- AddForeignKey
ALTER TABLE "vendor_item_skips" ADD CONSTRAINT "vendor_item_skips_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_item_skips" ADD CONSTRAINT "vendor_item_skips_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
