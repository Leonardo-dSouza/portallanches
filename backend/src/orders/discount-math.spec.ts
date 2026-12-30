import { UnprocessableEntityException } from '@nestjs/common';
import { discountCents, spreadCents } from './discount-math.js';

const heineken = { name: '"Heineken"', gross: 7200, quantity: 6, fee: 0 };

describe('discountCents', () => {
  it('fechar por R$: o desconto é a diferença para o valor final', () => {
    const choice = { kind: 'CLOSE_AT', value: '50.00' } as const;
    expect(discountCents(choice, heineken)).toBe(2200);
  });

  it('fechar o pedido por R$: o valor final inclui a taxa, que não entra no desconto', () => {
    const order = { name: 'o pedido', gross: 4000, quantity: 1, fee: 500 };
    const choice = { kind: 'CLOSE_AT', value: '40.00' } as const;
    expect(discountCents(choice, order)).toBe(500);
    expect(() =>
      discountCents({ kind: 'CLOSE_AT', value: '4.00' }, order),
    ).toThrow(/taxa de entrega 5\.00/);
  });

  it('porcentagem arredonda ao centavo', () => {
    const choice = { kind: 'PERCENT', value: '10.00' } as const;
    expect(discountCents(choice, { ...heineken, gross: 1785 })).toBe(179);
  });

  it('preço de custo é por unidade', () => {
    const choice = { kind: 'COST', value: '5.49' } as const;
    expect(discountCents(choice, heineken)).toBe(7200 - 6 * 549);
  });

  it('brinde tira tudo', () => {
    expect(discountCents({ kind: 'GIFT', value: null }, heineken)).toBe(7200);
  });

  it('valor que não diminui o preço é recusado com o recebido e o esperado', () => {
    const asIs = { kind: 'CLOSE_AT', value: '72.00' } as const;
    const above = { kind: 'COST', value: '13.00' } as const;
    expect(() => discountCents(asIs, heineken)).toThrow(
      UnprocessableEntityException,
    );
    expect(() => discountCents(above, heineken)).toThrow(
      /"Heineken".*13\.00.*menor que 72\.00/,
    );
  });

  it('nada a descontar: item de R$ 0,00 não vira brinde', () => {
    const free = { ...heineken, gross: 0 };
    expect(() => discountCents({ kind: 'GIFT', value: null }, free)).toThrow(
      UnprocessableEntityException,
    );
  });
});

describe('spreadCents', () => {
  it('a soma das partes é sempre o total, com a sobra nas maiores frações', () => {
    expect(spreadCents(100, [333, 333, 334])).toEqual([33, 33, 34]);
    expect(spreadCents(10, [100, 100, 100])).toEqual([4, 3, 3]);
  });

  it('nenhuma parte passa do peso dela', () => {
    expect(spreadCents(7, [5, 2, 0])).toEqual([5, 2, 0]);
    expect(spreadCents(6, [5, 2, 0])).toEqual([4, 2, 0]);
  });

  it('sem nada a repartir fica zero', () => {
    expect(spreadCents(0, [0, 0])).toEqual([0, 0]);
  });
});
