-- Assistente, Etapa 1.5 (consultas): cartões e rastro por passo, apelidos aprendidos por clique e perguntas
-- salvas. Só aditiva: a imagem anterior ignora as colunas e tabelas novas (rollback = imagem anterior).

-- CreateEnum
CREATE TYPE "AssistantRunStepKind" AS ENUM ('MODEL', 'TOOL');

-- CreateEnum
CREATE TYPE "AssistantItemKind" AS ENUM ('PRODUCT', 'SUPPLY');

-- AlterTable
ALTER TABLE "assistant_messages" ADD COLUMN     "cards" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "refine_of" INTEGER,
ADD COLUMN     "run_id" INTEGER,
ADD COLUMN     "unverified" JSONB NOT NULL DEFAULT '[]';

-- AlterTable
ALTER TABLE "assistant_runs" ADD COLUMN     "unverified_count" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "assistant_run_steps" (
    "id" SERIAL NOT NULL,
    "run_id" INTEGER NOT NULL,
    "index" INTEGER NOT NULL,
    "kind" "AssistantRunStepKind" NOT NULL,
    "tool" TEXT,
    "input" JSONB,
    "output" JSONB,
    "outcome" TEXT,
    "duration_ms" INTEGER NOT NULL DEFAULT 0,
    "input_tokens" INTEGER NOT NULL DEFAULT 0,
    "output_tokens" INTEGER NOT NULL DEFAULT 0,
    "cached_tokens" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assistant_run_steps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assistant_item_aliases" (
    "id" SERIAL NOT NULL,
    "kind" "AssistantItemKind" NOT NULL,
    "alias" TEXT NOT NULL,
    "item_ids" INTEGER[],
    "created_by" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assistant_item_aliases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assistant_shortcuts" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "label" VARCHAR(40) NOT NULL,
    "tool" TEXT NOT NULL,
    "input" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assistant_shortcuts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "assistant_run_steps_run_id_index_key" ON "assistant_run_steps"("run_id", "index");

-- CreateIndex
CREATE UNIQUE INDEX "assistant_item_aliases_kind_alias_key" ON "assistant_item_aliases"("kind", "alias");

-- CreateIndex
CREATE INDEX "assistant_shortcuts_user_id_idx" ON "assistant_shortcuts"("user_id");

-- AddForeignKey
ALTER TABLE "assistant_messages" ADD CONSTRAINT "assistant_messages_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "assistant_runs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assistant_messages" ADD CONSTRAINT "assistant_messages_refine_of_fkey" FOREIGN KEY ("refine_of") REFERENCES "assistant_messages"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assistant_run_steps" ADD CONSTRAINT "assistant_run_steps_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "assistant_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assistant_item_aliases" ADD CONSTRAINT "assistant_item_aliases_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assistant_shortcuts" ADD CONSTRAINT "assistant_shortcuts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

