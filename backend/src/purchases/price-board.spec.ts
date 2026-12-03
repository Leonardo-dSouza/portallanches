import { describe, expect, it } from 'vitest';
import { buildPriceBoard } from './price-board.js';
import type { LinkedPurchase } from './purchase-records.js';

const bacon = (
  overrides: Partial<LinkedPurchase> & { purchaseKey: string },
): LinkedPurchase => ({
  supplyId: 10,
  supplyName: 'Bacon',
  countUnit: 'kg',
  productName: 'Bacon Seara kg',
  marketKey: 'v2',
  vendorName: 'Assaí',
  issuedAt: new Date('2026-11-11T12:00:00Z'),
  position: 1,
  unitPrice: '36.90',
  baseQuantity: '1',
  total: '36.90',
  ...overrides,
});

/** Bacon Seara no Assaí (2 compras) e no Spani, Bacon Aurora no Frios & Cia, hambúrguer em caixa. */
const PURCHASES: LinkedPurchase[] = [
  bacon({ purchaseKey: 'n11', total: '73.80' }),
  bacon({
    purchaseKey: 'n5',
    issuedAt: new Date('2026-11-01T12:00:00Z'),
    unitPrice: '38.00',
    total: '38.00',
  }),
  bacon({
    purchaseKey: 'n3',
    productName: 'bacon seara KG',
    marketKey: 'v3',
    vendorName: 'Spani',
    issuedAt: new Date('2026-10-28T12:00:00Z'),
    unitPrice: '38.50',
    total: '77.00',
  }),
  bacon({
    purchaseKey: 'n8',
    productName: 'Bacon Aurora manta kg',
    marketKey: 'v8',
    vendorName: 'Frios & Cia',
    issuedAt: new Date('2026-11-05T12:00:00Z'),
    unitPrice: '41.90',
    total: '41.90',
  }),
  {
    supplyId: 24,
    supplyName: 'Hambúrguer 56g',
    countUnit: 'un',
    productName: 'Hambúrguer Seara 56g',
    marketKey: 'v2',
    vendorName: 'Assaí',
    purchaseKey: 'n12',
    issuedAt: new Date('2026-11-10T12:00:00Z'),
    position: 4,
    unitPrice: '38.90',
    baseQuantity: '36',
    total: '77.80',
  },
];

describe('buildPriceBoard', () => {
  it('um insumo por linha, em ordem de nome, com o último pago e o mais barato', () => {
    const [baconRow, burgerRow] = buildPriceBoard(PURCHASES);

    expect(baconRow).toMatchObject({
      supplyId: 10,
      supplyName: 'Bacon',
      countUnit: 'kg',
      last: {
        productName: 'Bacon Seara kg',
        vendorName: 'Assaí',
        paidPerUnit: '36.9',
        issuedAt: '2026-11-11T12:00:00.000Z',
      },
      cheapest: { productName: 'Bacon Seara kg', vendorName: 'Assaí' },
      spent: '230.70',
      purchaseCount: 4,
    });
    expect(burgerRow.last.paidPerUnit).toBe('1.0806');
  });

  // 2026-12-02: o dono esperava a compra mais recente primeiro, não a mais barata.
  it('ofertas (marca + mercado) com o último preço, da mais recente à mais antiga; o mais barato marcado', () => {
    const [baconRow] = buildPriceBoard(PURCHASES);

    expect(baconRow.offers).toEqual([
      {
        productName: 'Bacon Seara kg',
        vendorName: 'Assaí',
        paidPerUnit: '36.9',
        issuedAt: '2026-11-11T12:00:00.000Z',
        purchaseCount: 2,
        cheapest: true,
      },
      {
        productName: 'Bacon Aurora manta kg',
        vendorName: 'Frios & Cia',
        paidPerUnit: '41.9',
        issuedAt: '2026-11-05T12:00:00.000Z',
        purchaseCount: 1,
        cheapest: false,
      },
      {
        productName: 'bacon seara KG',
        vendorName: 'Spani',
        paidPerUnit: '38.5',
        issuedAt: '2026-10-28T12:00:00.000Z',
        purchaseCount: 1,
        cheapest: false,
      },
    ]);
  });

  it('o mais barato antigo continua marcado, mas não sobe para o topo da lista', () => {
    const [row] = buildPriceBoard([
      bacon({ purchaseKey: 'n9', unitPrice: '29.90' }),
      bacon({
        purchaseKey: 'n2',
        productName: 'Bacon Rezende kg',
        issuedAt: new Date('2026-08-29T12:00:00Z'),
        unitPrice: '26.90',
      }),
    ]);

    expect(row.offers.map((o) => [o.productName, o.cheapest])).toEqual([
      ['Bacon Seara kg', false],
      ['Bacon Rezende kg', true],
    ]);
    expect(row.cheapest.productName).toBe('Bacon Rezende kg');
  });

  it('preço empatado entre mercados: o mais barato é o da compra mais recente', () => {
    const [row] = buildPriceBoard([
      bacon({ purchaseKey: 'n1', issuedAt: new Date('2026-11-01T12:00:00Z') }),
      bacon({ purchaseKey: 'n2', marketKey: 'v3', vendorName: 'Spani' }),
    ]);

    expect(row.cheapest.vendorName).toBe('Spani');
  });

  it('linhas repetidas da mesma nota são uma compra (como em Por produto)', () => {
    const [row] = buildPriceBoard([
      bacon({ purchaseKey: 'n7', total: '20.00' }),
      bacon({ purchaseKey: 'n7', total: '15.00' }),
      bacon({ purchaseKey: 'n9', issuedAt: new Date('2026-11-01T12:00:00Z') }),
    ]);

    expect(row.purchaseCount).toBe(2);
    expect(row.offers[0].purchaseCount).toBe(2);
    expect(row.spent).toBe('71.90');
  });

  it('mercado de nota e fornecedor de gasto com o mesmo nome não se juntam (agrupa por marketKey)', () => {
    const [row] = buildPriceBoard([
      bacon({
        purchaseKey: 'n1',
        marketKey: 'v4',
        vendorName: 'Atacadão',
      }),
      bacon({
        purchaseKey: 'g2',
        marketKey: 't4',
        vendorName: 'Atacadão',
        issuedAt: new Date('2026-11-01T12:00:00Z'),
        unitPrice: '30.00',
      }),
    ]);

    expect(row.offers).toHaveLength(2);
    expect(row.cheapest.paidPerUnit).toBe('30');
  });

  it('duas linhas da mesma nota: o último pago não depende da ordem do banco', () => {
    const first = bacon({ purchaseKey: 'n7', position: 1, unitPrice: '36.90' });
    const second = bacon({
      purchaseKey: 'n7',
      position: 2,
      unitPrice: '39.90',
    });

    const [inOrder] = buildPriceBoard([first, second]);
    const [reversed] = buildPriceBoard([second, first]);

    expect(inOrder.last.paidPerUnit).toBe('39.9');
    expect(reversed.last.paidPerUnit).toBe('39.9');
    expect(reversed.offers[0].paidPerUnit).toBe('39.9');
  });

  it('sem compras ligadas, quadro vazio', () => {
    expect(buildPriceBoard([])).toEqual([]);
  });
});
