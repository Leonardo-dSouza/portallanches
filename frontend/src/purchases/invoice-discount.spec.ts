import { describe, expect, it } from 'vitest';
import type { InvoiceItem, InvoiceView } from '../api/invoice-types';
import {
  checkBusinessDiscount,
  marksWithDiscount,
  resetBusinessDiscount,
  shownBusinessDiscount,
} from './invoice-discount';

const item = (position: number, total: string): InvoiceItem => ({
  position,
  code: String(4700 + position),
  description: `ITEM ${position}`,
  quantity: '1',
  unit: 'UN',
  unitPrice: total,
  total,
});

// Nota com desconto de R$ 1,80: o bacon (R$ 24,83) e um chiclete (R$ 0,50).
function invoiceWithDiscount(fields: Partial<InvoiceView> = {}): InvoiceView {
  return {
    accessKey: '35261100000000000000650010000959971000000000',
    vendorName: 'Exemplo',
    legalName: 'EXEMPLO COMERCIO LTDA',
    issuerCnpj: '00000000000191',
    number: 95997,
    series: 404,
    issuedAt: '2026-09-22T20:14:11.000Z',
    itemsTotal: '25.33',
    discount: '1.80',
    amountDue: '23.53',
    paymentLabel: 'Outros',
    expenseAmount: null,
    items: [item(1, '24.83'), item(2, '0.50')],
    ...fields,
  };
}

describe('checkBusinessDiscount', () => {
  it('texto que não é valor avisa', () => {
    expect(checkBusinessDiscount('abc', invoiceWithDiscount(), [1])).toEqual({
      problem: 'Valor inválido para o desconto',
      parsed: null,
    });
  });

  it('item de fora maior que o desconto: vale de zero até o desconto da nota', () => {
    const invoice = invoiceWithDiscount();
    expect(checkBusinessDiscount('1,00', invoice, [1])).toEqual({
      problem: null,
      parsed: '1.00',
    });
    expect(checkBusinessDiscount('0', invoice, [1]).problem).toBeNull();
    expect(checkBusinessDiscount('2,00', invoice, [1]).problem).toMatch(
      /^O desconto deve ficar entre R\$\s0,00 e R\$\s1,80$/,
    );
  });

  it('item de fora pequeno: a lanchonete fica com pelo menos o resto do desconto', () => {
    const check = checkBusinessDiscount('1,00', invoiceWithDiscount(), [2]);
    expect(check.problem).toMatch(/entre R\$\s1,30 e R\$\s1,80$/);
    expect(
      checkBusinessDiscount('1,30', invoiceWithDiscount(), [2]).parsed,
    ).toBe('1.30');
  });
});

describe('desconto mostrado e desconto de volta', () => {
  const invoice = invoiceWithDiscount({ businessDiscount: '1.20' });

  it('sem item de fora, os dois são o desconto da nota inteira', () => {
    expect(shownBusinessDiscount(invoice, [], '0.50')).toBe('1.80');
    expect(resetBusinessDiscount(invoice, [], '0.50')).toBe('1.80');
  });

  it('com item, vale o marcado; sem marcado, o mostrado usa o gravado e o de volta, o da nota', () => {
    expect(shownBusinessDiscount(invoice, [1], '0.50')).toBe('0.50');
    expect(resetBusinessDiscount(invoice, [1], '0.50')).toBe('0.50');
    expect(shownBusinessDiscount(invoice, [1], null)).toBe('1.20');
    expect(resetBusinessDiscount(invoice, [1], null)).toBe('1.80');
  });
});

describe('marksWithDiscount', () => {
  it('monta as marcas com o desconto da lanchonete dado', () => {
    const marks = marksWithDiscount(invoiceWithDiscount(), [2], '1.30');
    expect(marks.positions).toEqual([2]);
    expect(marks.businessDiscount).toBe('1.30');
    expect(marks.grossCents).toBe(50);
  });
});
