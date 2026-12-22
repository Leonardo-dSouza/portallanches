-- Bot de consultas pelo WhatsApp: canal da conversa e registro das mensagens recebidas (uma resposta por mensagem).
-- Só aditiva: a imagem anterior ignora a coluna e a tabela novas (rollback = imagem anterior).

-- CreateEnum
CREATE TYPE "AssistantChannel" AS ENUM ('TAB', 'WHATSAPP');

-- CreateEnum
CREATE TYPE "WhatsappMessageStatus" AS ENUM ('RECEIVED', 'ANSWERED', 'FAILED');

-- AlterTable
ALTER TABLE "assistant_conversations" ADD COLUMN     "channel" "AssistantChannel" NOT NULL DEFAULT 'TAB';

-- CreateTable
CREATE TABLE "whatsapp_messages" (
    "id" SERIAL NOT NULL,
    "meta_id" TEXT NOT NULL,
    "user_id" INTEGER NOT NULL,
    "phone" TEXT NOT NULL,
    "status" "WhatsappMessageStatus" NOT NULL DEFAULT 'RECEIVED',
    "sent_count" INTEGER NOT NULL DEFAULT 0,
    "answer_message_id" INTEGER,
    "sent_at" TIMESTAMPTZ NOT NULL,
    "received_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ,

    CONSTRAINT "whatsapp_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "whatsapp_messages_meta_id_key" ON "whatsapp_messages"("meta_id");

-- CreateIndex
CREATE INDEX "whatsapp_messages_user_id_phone_id_idx" ON "whatsapp_messages"("user_id", "phone", "id");

-- CreateIndex
CREATE INDEX "whatsapp_messages_received_at_idx" ON "whatsapp_messages"("received_at");

-- AddForeignKey
ALTER TABLE "whatsapp_messages" ADD CONSTRAINT "whatsapp_messages_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

