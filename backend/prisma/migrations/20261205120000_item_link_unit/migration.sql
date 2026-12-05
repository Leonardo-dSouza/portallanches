-- Ligação lembra a unidade da linha da nota (2026-12-05): o mesmo código veio como fardo (1 FD) e
-- como lata avulsa (12 UN) no mesmo mercado, e 12 UN × fardo 12 entraram como 144 latas.
ALTER TABLE "vendor_item_links" ADD COLUMN "unit" VARCHAR(10);

-- Unidades de cada código nas notas do mercado, com o preço unitário médio de cada uma.
WITH line_units AS (
    SELECT p.vendor_id, i.code, UPPER(TRIM(i.unit)) AS unit, MIN(i.unit) AS raw_unit,
           AVG(i.unit_price) AS avg_price
    FROM "purchase_invoice_items" i
    JOIN "purchase_invoices" p ON p.id = i.invoice_id
    GROUP BY p.vendor_id, i.code, UPPER(TRIM(i.unit))
),
ranked AS (
    SELECT lu.*, COUNT(*) OVER (PARTITION BY vendor_id, code) AS unit_count,
           ROW_NUMBER() OVER (PARTITION BY vendor_id, code ORDER BY avg_price DESC) AS by_price
    FROM line_units lu
)
-- Uma unidade só: é ela. Várias e embalagem com mais de 1: a mais cara por linha é a da embalagem
-- (o fardo custa mais que a lata). Várias com base 1: fica nulo, a conta é a mesma em qualquer uma.
UPDATE "vendor_item_links" l
SET "unit" = r.raw_unit
FROM ranked r
WHERE r.vendor_id = l.vendor_id
  AND r.code = l.code
  AND r.by_price = 1
  AND (r.unit_count = 1 OR l.base_quantity <> 1);
