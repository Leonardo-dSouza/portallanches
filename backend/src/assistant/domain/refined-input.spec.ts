import { refinedToolInput } from './refined-input.js';

const NOVEMBER = {
  kind: 'period' as const,
  period: { de: '2026-11-01', ate: '2026-11-30' },
};

describe('refinedToolInput', () => {
  it('período troca o `periodo` gravado e mantém o resto da entrada', () => {
    const stored = { busca: 'coca', periodo: { mes: 10 } };

    expect(refinedToolInput('get_product_sales', stored, NOVEMBER)).toEqual({
      busca: 'coca',
      periodo: { de: '2026-11-01', ate: '2026-11-30' },
    });
  });

  it('série por mês: período vira deMes/ateMes e o "desde o início" sai', () => {
    const stored = { desdeOInicio: true, ateMes: '2026-12' };
    const range = {
      kind: 'period' as const,
      period: { de: '2026-10-01', ate: '2026-12-16' },
    };

    expect(refinedToolInput('get_sales_by_month', stored, range)).toEqual({
      deMes: '2026-10',
      ateMes: '2026-12',
    });
  });

  it('incluir põe os ids nas vendas por produto e mantém a busca do dono', () => {
    const include = { kind: 'include' as const, productIds: [1, 5, 9] };

    expect(
      refinedToolInput('get_product_sales', { busca: 'coca' }, include),
    ).toEqual({ busca: 'coca', produtoIds: [1, 5, 9] });
  });

  it('incluir em outra ferramenta e entrada gravada que não é objeto: null', () => {
    const include = { kind: 'include' as const, productIds: [3] };

    expect(refinedToolInput('get_supply_prices', {}, include)).toBeNull();
    expect(refinedToolInput('get_product_sales', 'coca', NOVEMBER)).toBeNull();
  });
});
