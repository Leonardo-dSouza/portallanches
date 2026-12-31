-- Cupom sem nota fiscal (2026-12-31): a compra pode não ter chave, número nem série. Só afrouxa: as notas gravadas não mudam.
ALTER TABLE "purchase_invoices" ALTER COLUMN "access_key" DROP NOT NULL,
  ALTER COLUMN "number" DROP NOT NULL,
  ALTER COLUMN "series" DROP NOT NULL;

-- Os três juntos ou nenhum: meio preenchido não é nota nem cupom.
ALTER TABLE "purchase_invoices" ADD CONSTRAINT "purchase_invoices_key_or_receipt"
  CHECK (num_nulls("access_key", "number", "series") IN (0, 3));

ALTER TABLE "invoice_drafts" ALTER COLUMN "access_key" DROP NOT NULL;
