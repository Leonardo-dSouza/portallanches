import {
  draftDiscountCents,
  isRefusedDiscount,
  type DraftDiscount,
} from './draft-discount';

const typed = (
  kind: DraftDiscount['kind'],
  value: string | null = null,
): DraftDiscount => ({ from: 'typed', kind, value });

const SIX_BEERS = { gross: 7200, size: 6, fee: 0 };

describe('draftDiscountCents', () => {
  it.each([
    [typed('GIFT'), 7200],
    [typed('COST', '5.49'), 3906],
    [typed('PERCENT', '10.00'), 720],
    [typed('CLOSE_AT', '60.00'), 1200],
    [null, 0],
  ])('%o tira %i centavos', (discount, expected) => {
    expect(draftDiscountCents(discount, SIX_BEERS)).toBe(expected);
  });

  it('a porcentagem arredonda como a API', () => {
    const base = { gross: 1785, size: 1, fee: 0 };
    expect(draftDiscountCents(typed('PERCENT', '10.00'), base)).toBe(179);
  });

  it('"Fechar por" do pedido é o total com a taxa', () => {
    const base = { gross: 4780, size: 4780, fee: 500 };
    expect(draftDiscountCents(typed('CLOSE_AT', '50.00'), base)).toBe(280);
  });

  it('o salvo encolhe na proporção e nunca aumenta', () => {
    const saved: DraftDiscount = {
      from: 'saved',
      kind: 'COST',
      amount: '39.06',
      base: 6,
    };
    const half = { gross: 3600, size: 3, fee: 0 };
    const more = { gross: 9600, size: 8, fee: 0 };
    expect(draftDiscountCents(saved, half)).toBe(1953);
    expect(draftDiscountCents(saved, more)).toBe(3906);
  });
});

describe('isRefusedDiscount', () => {
  it('custo igual ou maior que a venda não é desconto', () => {
    expect(isRefusedDiscount(typed('COST', '12.00'), SIX_BEERS)).toBe(true);
    expect(draftDiscountCents(typed('COST', '13.00'), SIX_BEERS)).toBe(0);
  });

  it('"Fechar por" menor que a taxa é recusado', () => {
    const base = { gross: 4780, size: 4780, fee: 500 };
    expect(isRefusedDiscount(typed('CLOSE_AT', '4.00'), base)).toBe(true);
  });

  it('sem desconto ou com o salvo, nada a recusar', () => {
    expect(isRefusedDiscount(undefined, SIX_BEERS)).toBe(false);
  });
});
