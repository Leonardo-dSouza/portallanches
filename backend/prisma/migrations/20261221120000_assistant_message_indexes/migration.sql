-- Índices das chaves estrangeiras da Etapa 1.5 em assistant_messages: apagar conversa (cascata) conferia
-- refine_of por varredura. Só aditiva (rollback = imagem anterior).

-- CreateIndex
CREATE INDEX "assistant_messages_run_id_idx" ON "assistant_messages"("run_id");

-- CreateIndex
CREATE INDEX "assistant_messages_refine_of_idx" ON "assistant_messages"("refine_of");

