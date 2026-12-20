import {
  BadRequestException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  COUPON_ITEMS,
  COUPON_NOTE_DISCOUNT,
  couponWithDiscountsOn,
} from './discounted-coupon.fixture.js';
import {
  assertItemDiscounts,
  assertOutsidePositions,
  checkedBusinessDiscount,
  calculateInvoiceSplit,
  derivedBusinessDiscount,
  latestOutsideCodes,
  outsideGrossCentsOf,
  outsidePositionsOf,
  suggestedOutsidePositions,
  withItemDiscounts,
} from './outside-items.js';

describe('calculateInvoiceSplit (exemplo real, 2026-11-08)', () => {
  // Exemplo real: a pagar 43,14; desconto 7,19; torresmo de fora 28,56 cheio.
  const REAL_INVOICE = {
    amountDueCents: 4314,
    outsideGrossCents: 2856,
    discountCents: 719,
  };

  it('ponta 1: desconto da lanchonete zero joga todo o desconto para o item de fora', () => {
    const result = calculateInvoiceSplit({
      ...REAL_INVOICE,
      businessDiscountCents: 0,
    });
    expect(result).toEqual({ outsideNetCents: 2137, businessCents: 2177 });
  });

  it('ponta 2: desconto da lanchonete inteiro mantém o comportamento de hoje', () => {
    const result = calculateInvoiceSplit({
      ...REAL_INVOICE,
      businessDiscountCents: 719,
    });
    expect(result).toEqual({ outsideNetCents: 2856, businessCents: 1458 });
  });

  it('valor no meio: desconto da lanchonete de R$ 3,00 reparte o desconto entre as duas partes', () => {
    const result = calculateInvoiceSplit({
      ...REAL_INVOICE,
      businessDiscountCents: 300,
    });
    expect(result).toEqual({ outsideNetCents: 2437, businessCents: 1877 });
  });

  it('sem item de fora: todo o valor a pagar fica para a lanchonete', () => {
    const result = calculateInvoiceSplit({
      ...REAL_INVOICE,
      outsideGrossCents: 0,
      businessDiscountCents: 0,
    });
    expect(result).toEqual({ outsideNetCents: 0, businessCents: 4314 });
  });
});

describe('outsideGrossCentsOf', () => {
  it('soma apenas as linhas marcadas como fora em centavos', () => {
    const items = [
      { position: 1, total: '24.83' },
      { position: 2, total: '4.89' },
      { position: 3, total: '10.00' },
    ];
    expect(outsideGrossCentsOf(items, [2, 3])).toBe(1489);
    expect(outsideGrossCentsOf(items, [])).toBe(0);
  });
});

describe('assertOutsidePositions', () => {
  it('aceita nenhuma ou algumas posições da nota', () => {
    expect(() => assertOutsidePositions([], 3)).not.toThrow();
    expect(() => assertOutsidePositions([1, 3], 3)).not.toThrow();
  });

  it('posição fora da nota é 400 com a posição e o intervalo', () => {
    expect(() => assertOutsidePositions([4], 3)).toThrow(BadRequestException);
    expect(() => assertOutsidePositions([4], 3)).toThrow(
      'Item 4 não existe na nota (itens 1 a 3)',
    );
  });

  it('a nota inteira fora da lanchonete não é gasto (422)', () => {
    expect(() => assertOutsidePositions([1, 2, 3], 3)).toThrow(
      UnprocessableEntityException,
    );
    expect(() => assertOutsidePositions([3, 1, 2], 3)).toThrow(
      'A nota inteira está fora da lanchonete (3 de 3 itens): tire a nota do gasto ou desmarque um item',
    );
  });
});

describe('latestOutsideCodes', () => {
  it('vale a decisão da nota mais recente de cada código', () => {
    // Da mais nova para a mais antiga, como o repositório devolve.
    const codes = latestOutsideCodes([
      { code: 'pao', outsideBusiness: true },
      { code: 'bacon', outsideBusiness: false },
      { code: 'bacon', outsideBusiness: true },
      { code: 'pao', outsideBusiness: false },
    ]);
    expect([...codes]).toEqual(['pao']);
  });
});

describe('suggestedOutsidePositions', () => {
  it('marca as linhas com código lembrado (o produto repetido em várias linhas também)', () => {
    const items = [
      { position: 1, code: 'bacon' },
      { position: 2, code: 'pao' },
      { position: 3, code: 'pao' },
    ];
    expect(suggestedOutsidePositions(items, new Set(['pao']))).toEqual([2, 3]);
  });
});

describe('outsidePositionsOf', () => {
  it('lista só as posições marcadas como fora', () => {
    expect(
      outsidePositionsOf([
        { position: 1, outsideBusiness: false },
        { position: 2, outsideBusiness: true },
        { position: 3, outsideBusiness: true },
      ]),
    ).toEqual([2, 3]);
  });
});

describe('derivedBusinessDiscount (cupom de 2026-12-19: desconto não digitado é de item de fora)', () => {
  const cupom = couponWithDiscountsOn([1, 2, 4, 5]);
  const onlyFirstTwo = couponWithDiscountsOn([1, 2]);
  const onlyFirstThree = couponWithDiscountsOn([1, 2, 4]);

  it('sem item de fora, a lanchonete fica com o desconto inteiro da nota', () => {
    expect(derivedBusinessDiscount(cupom, [], '9.36')).toBe('9.36');
  });

  it('item de fora sem desconto digitado nele: os 4 descontos são da lanchonete', () => {
    expect(derivedBusinessDiscount(cupom, [3], '9.36')).toBe('9.36');
  });

  it('o desconto não digitado vai para o item de fora', () => {
    expect(derivedBusinessDiscount(onlyFirstTwo, [3], '9.36')).toBe('4.56');
  });

  it('sobra sem item de fora para absorver fica na lanchonete', () => {
    expect(derivedBusinessDiscount(onlyFirstThree, [], '9.36')).toBe('9.36');
  });

  it('sobra de 2,40 cabe nos 36,60 da cerveja de fora', () => {
    expect(derivedBusinessDiscount(onlyFirstThree, [7], '9.36')).toBe('6.96');
  });

  it('item de fora de 1,00 só absorve 1,00 da sobra', () => {
    const withCheapOutside = [
      ...onlyFirstThree,
      { position: 9, total: '1.00', discount: '0.00' },
    ];
    expect(derivedBusinessDiscount(withCheapOutside, [9], '9.36')).toBe('8.36');
  });

  it('desconto digitado num item marcado de fora não conta para a lanchonete', () => {
    expect(derivedBusinessDiscount(cupom, [2, 3], '9.36')).toBe('7.20');
  });
});

describe('assertItemDiscounts', () => {
  const cupom = couponWithDiscountsOn([1, 2, 4, 5]);

  it('aceita os descontos do cupom', () => {
    expect(() =>
      assertItemDiscounts(cupom, COUPON_NOTE_DISCOUNT),
    ).not.toThrow();
  });

  it('desconto maior que o total do item é 400 com o recebido e o teto', () => {
    const tooBig = cupom.map((item) =>
      item.position === 2 ? { ...item, discount: '50.00' } : item,
    );
    expect(() => assertItemDiscounts(tooBig, '60.00')).toThrow(
      BadRequestException,
    );
    expect(() => assertItemDiscounts(tooBig, '60.00')).toThrow(
      'Desconto do item 2 maior que o total: recebido 50.00, esperado até 42.90',
    );
  });

  it('soma maior que o desconto da nota é 400 com a soma e o desconto da nota', () => {
    const extra = cupom.map((item) =>
      item.position === 3 ? { ...item, discount: '0.64' } : item,
    );
    expect(() => assertItemDiscounts(extra, '9.36')).toThrow(
      'Soma dos descontos dos itens maior que o desconto da nota: recebido 10.00, esperado até 9.36',
    );
  });
});

describe('withItemDiscounts', () => {
  const stored = COUPON_ITEMS.map(({ position, total, discount }) => ({
    position,
    total,
    discount,
  }));

  it('sem lista, mantém o desconto gravado de cada item (ou 0,00)', () => {
    expect(withItemDiscounts(stored, undefined)).toEqual(stored);
    expect(
      withItemDiscounts([{ position: 1, total: '5.00' }], undefined),
    ).toEqual([{ position: 1, total: '5.00', discount: '0.00' }]);
  });

  it('lista vazia zera todos os descontos', () => {
    const zeroed = withItemDiscounts(stored, []);
    expect(zeroed.every((item) => item.discount === '0.00')).toBe(true);
  });

  it('lista troca todos: posição fora da lista vale 0,00', () => {
    const result = withItemDiscounts(stored, [
      { position: 3, discount: '1.00' },
    ]);
    expect(result.find((i) => i.position === 3)?.discount).toBe('1.00');
    expect(result.find((i) => i.position === 2)?.discount).toBe('0.00');
  });

  it('posição que não existe na nota é 400 com a posição e o intervalo', () => {
    expect(() =>
      withItemDiscounts(stored, [{ position: 12, discount: '1.00' }]),
    ).toThrow('Item 12 não existe na nota (itens 1 a 8)');
  });
});

describe('checkedBusinessDiscount', () => {
  const cupom = couponWithDiscountsOn([1, 2, 4, 5]);

  it('confere posições e descontos e devolve o desconto da lanchonete', () => {
    expect(checkedBusinessDiscount(cupom, [3], '9.36')).toBe('9.36');
    expect(
      checkedBusinessDiscount(couponWithDiscountsOn([1, 2]), [3], '9.36'),
    ).toBe('4.56');
  });

  it('recusa posição fora da nota antes de olhar o desconto', () => {
    expect(() => checkedBusinessDiscount(cupom, [9], '9.36')).toThrow(
      'Item 9 não existe na nota (itens 1 a 8)',
    );
  });

  it('recusa soma de descontos acima do desconto da nota', () => {
    expect(() => checkedBusinessDiscount(cupom, [3], '5.00')).toThrow(
      'Soma dos descontos dos itens maior que o desconto da nota: recebido 9.36, esperado até 5.00',
    );
  });
});
