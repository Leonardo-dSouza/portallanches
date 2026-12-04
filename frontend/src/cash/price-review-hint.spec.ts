import { describe, expect, it } from 'vitest';
import { priceReviewHint } from './price-review-hint';

describe('priceReviewHint', () => {
  it('sem itens ou com a soma certa não avisa', () => {
    expect(priceReviewHint([], '10,00')).toBeNull();
    expect(priceReviewHint(['69,60', '90,60'], '160,20')).toBeNull();
  });

  it('conta os itens sem valor', () => {
    expect(priceReviewHint(['69,60', '', ''], '160,20')).toBe(
      'Falta o valor de 2 itens: preencha para a soma bater com o gasto (R$ 160,20).',
    );
  });

  it('mostra a soma e o gasto quando não batem', () => {
    expect(priceReviewHint(['69,60', '57,60'], '130,00')).toBe(
      'A soma dos itens (R$ 127,20) não bate com o gasto (R$ 130,00): ajuste o valor dos itens.',
    );
  });
});
