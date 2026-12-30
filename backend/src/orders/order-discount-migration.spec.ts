import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const sql = readFileSync(
  resolve(
    import.meta.dirname,
    '../../prisma/migrations/20261230120000_order_discount/migration.sql',
  ),
  'utf-8',
);

describe('Migration order_discount (2026-12-30)', () => {
  it('só acrescenta: nada é apagado, renomeado nem reescrito', () => {
    expect(sql).not.toMatch(/\b(DROP|RENAME|UPDATE|DELETE|ALTER COLUMN)\b/);
  });

  it('pedido antigo fica com desconto 0', () => {
    const defaults = sql.match(
      /"(own_)?discount" DECIMAL\(10,2\) NOT NULL DEFAULT 0/g,
    );
    expect(defaults).toHaveLength(4);
  });

  it('o banco recusa desconto maior que a linha', () => {
    expect(sql).toContain(
      'CHECK ("discount" BETWEEN 0 AND "quantity" * "unit_price")',
    );
  });
});
