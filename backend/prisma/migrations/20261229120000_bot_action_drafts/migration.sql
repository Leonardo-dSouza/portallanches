-- Lançamentos pelo WhatsApp: o gasto ou a compra em conversa espera aqui a confirmação.
-- Só aditiva: a imagem anterior ignora a tabela nova (rollback = imagem anterior).
-- CreateEnum
CREATE TYPE "BotActionStatus" AS ENUM ('OPEN', 'DONE', 'CANCELED');

-- CreateTable
CREATE TABLE "bot_action_drafts" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "details" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "status" "BotActionStatus" NOT NULL DEFAULT 'OPEN',
    "result_text" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "bot_action_drafts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "bot_action_drafts_user_id_status_id_idx" ON "bot_action_drafts"("user_id", "status", "id");

-- CreateIndex
CREATE INDEX "bot_action_drafts_updated_at_idx" ON "bot_action_drafts"("updated_at");

-- AddForeignKey
ALTER TABLE "bot_action_drafts" ADD CONSTRAINT "bot_action_drafts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

