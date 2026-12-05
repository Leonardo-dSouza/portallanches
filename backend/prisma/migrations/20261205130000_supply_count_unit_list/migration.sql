-- Unidade do insumo em lista fixa (2026-12-05): un, kg, L. Gramas e ml entram como kg e L na hora de
-- digitar a embalagem. O "pé" da alface vira "un" (1 un = 1 pé): as fichas e os lotes não mudam de número.
UPDATE "supplies"
SET "count_unit" = CASE
    WHEN LOWER(TRIM("count_unit")) = 'kg' THEN 'kg'
    WHEN LOWER(TRIM("count_unit")) IN ('l', 'lt', 'litro', 'litros') THEN 'L'
    ELSE 'un'
END
WHERE "count_unit" NOT IN ('un', 'kg', 'L');

ALTER TABLE "supplies"
    ADD CONSTRAINT "supplies_count_unit_check" CHECK ("count_unit" IN ('un', 'kg', 'L'));
