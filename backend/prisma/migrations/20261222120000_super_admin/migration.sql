-- Super admin (2026-12-22): só ele cria, desativa e troca a senha de outros admins. Aditiva.
ALTER TABLE "users" ADD COLUMN "super_admin" BOOLEAN NOT NULL DEFAULT false;

-- O admin ativo mais antigo assume: até aqui existia um login de admin só, compartilhado.
UPDATE "users" SET "super_admin" = true
WHERE "id" = (SELECT MIN("id") FROM "users" WHERE "role" = 'ADMIN' AND "active");

ALTER TABLE "users" ADD CONSTRAINT "users_super_admin_is_active_admin_chk"
  CHECK (NOT "super_admin" OR ("role" = 'ADMIN' AND "active"));
-- No máximo um.
CREATE UNIQUE INDEX "users_single_super_admin_key" ON "users" ("super_admin") WHERE "super_admin";
