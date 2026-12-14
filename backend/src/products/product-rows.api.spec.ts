import { Prisma } from '../generated/prisma/client.js';
import { datedPriceSelect, toDatedProduct } from './product-rows.api.js';

describe('datedPriceSelect', () => {
  it('pega a linha do histórico que valia no dia (a primeira com valid_until >= dia)', () => {
    expect(datedPriceSelect('2026-10-05').priceHistory).toEqual({
      where: { validUntil: { gte: new Date('2026-10-05T00:00:00Z') } },
      orderBy: { validUntil: 'asc' },
      take: 1,
      select: { salePrice: true },
    });
  });
});

describe('toDatedProduct', () => {
  it('converte preço, desativação e o preço que valia no dia', () => {
    const dated = toDatedProduct({
      salePrice: new Prisma.Decimal('19.9'),
      active: false,
      deactivatedOn: new Date('2026-10-08T00:00:00Z'),
      priceHistory: [{ salePrice: new Prisma.Decimal('17.8') }],
    });

    expect(dated).toEqual({
      salePrice: '19.90',
      active: false,
      deactivatedOn: '2026-10-08',
      supersededPrice: '17.80',
    });
  });

  it('sem preço nem histórico fica tudo nulo', () => {
    const dated = toDatedProduct({
      salePrice: null,
      active: true,
      deactivatedOn: null,
      priceHistory: [],
    });

    expect(dated).toEqual({
      salePrice: null,
      active: true,
      deactivatedOn: null,
      supersededPrice: null,
    });
  });
});
