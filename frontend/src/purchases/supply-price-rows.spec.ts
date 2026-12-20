import { describe, expect, it } from 'vitest';
import type { SupplyPriceRecord } from '../api/purchase-types';
import { mergeSameInvoiceLines } from './supply-price-rows';

// Nota do Assaí de 24/10 (2026-12-05): cada bandeja de ovo numa linha; a tabela repetia a linha.
const egg = (
  overrides: Partial<SupplyPriceRecord> = {},
): SupplyPriceRecord => ({
  source: 'invoice',
  invoiceId: 4,
  issuedAt: '2026-10-24T20:52:20.000Z',
  vendorName: 'Assaí',
  productName: 'Ovo branco extra',
  description: 'OVO BCO EXTRA 20UN',
  quantity: '1',
  unit: 'Un',
  unitPrice: '9.90',
  label: 'bandeja de 20',
  baseQuantity: '20',
  paidPerUnit: '0.495',
  grossPerUnit: null,
  basePerUnit: '0.7333',
  diffPercent: '-32.5',
  above: false,
  ...overrides,
});

describe('mergeSameInvoiceLines', () => {
  it('junta as linhas iguais da mesma nota somando a quantidade', () => {
    expect(mergeSameInvoiceLines([egg(), egg(), egg()])).toEqual([
      egg({ quantity: '3' }),
    ]);
  });

  it('mantém separadas notas, preços e descrições diferentes, na ordem', () => {
    const other = egg({ invoiceId: 58, quantity: '3', unitPrice: '9.79' });
    const pricier = egg({ unitPrice: '11.99', paidPerUnit: '0.5995' });
    expect(mergeSameInvoiceLines([egg(), other, pricier, egg()])).toEqual([
      egg({ quantity: '2' }),
      other,
      pricier,
    ]);
  });

  it('gastos sem nota não se juntam (não têm nota para comparar)', () => {
    const bread = egg({ source: 'expense', invoiceId: null });
    expect(mergeSameInvoiceLines([bread, bread])).toEqual([bread, bread]);
  });
});
