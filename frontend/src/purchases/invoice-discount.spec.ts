import { checkItemDiscount } from './invoice-discount';

describe('checkItemDiscount (2026-12-19)', () => {
  const COCA = { total: '42.90' };

  it('valor com vírgula vira o da API', () => {
    expect(checkItemDiscount('2,16', COCA)).toEqual({
      problem: null,
      parsed: '2.16',
    });
  });

  it('campo vazio vale 0', () => {
    expect(checkItemDiscount('  ', COCA)).toEqual({
      problem: null,
      parsed: '0.00',
    });
  });

  it('vírgula no fim (no meio da digitação, "2,") não avisa', () => {
    expect(checkItemDiscount('2,', COCA)).toEqual({
      problem: null,
      parsed: '2.00',
    });
  });

  it('texto que não é valor avisa', () => {
    expect(checkItemDiscount('2,1x', COCA)).toEqual({
      problem: 'Valor inválido para o desconto',
      parsed: null,
    });
  });

  it('desconto maior que o total do item avisa com o total', () => {
    expect(checkItemDiscount('50,00', COCA)).toEqual({
      problem: 'Desconto maior que o total do item (R$ 42,90)',
      parsed: null,
    });
  });
});
