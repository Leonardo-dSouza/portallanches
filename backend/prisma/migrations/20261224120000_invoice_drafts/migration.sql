-- Notas pelo WhatsApp: a nota lida espera aqui a confirmação de quem mandou a foto.
-- Só aditiva: a imagem anterior ignora a tabela nova (rollback = imagem anterior).

-- CreateEnum
CREATE TYPE "InvoiceDraftStatus" AS ENUM ('OPEN', 'SAVING');

-- CreateTable
CREATE TABLE "invoice_drafts" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "access_key" CHAR(44) NOT NULL,
    "invoice" JSONB NOT NULL,
    "choices" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "status" "InvoiceDraftStatus" NOT NULL DEFAULT 'OPEN',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "invoice_drafts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "invoice_drafts_user_id_id_idx" ON "invoice_drafts"("user_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "invoice_drafts_user_id_access_key_key" ON "invoice_drafts"("user_id", "access_key");

-- AddForeignKey
ALTER TABLE "invoice_drafts" ADD CONSTRAINT "invoice_drafts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

