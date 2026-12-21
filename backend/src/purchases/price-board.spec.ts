import { describe, expect, it } from 'vitest';
import { buildPriceBoard, buildPriceHistory } from './price-board.js';
import type { LinkedPurchase } from './purchase-records.js';

const bacon = (
  overrides: Partial<LinkedPurchase> & { purchaseKey: string },
): LinkedPurchase => ({
  paidUnitPrice: overrides.unitPrice ?? '36.90',
  discount: '0.00',
  supplyId: 10,
  supplyName: 'Bacon',
  countUnit: 'kg',
  productName: 'Bacon Seara kg',
  marketKey: 'v2',
  vendorName: 'Assaí',
  issuedAt: new Date('2026-11-11T12:00:00Z'),
  position: 1,
  unitPrice: '36.90',
  quantity: '1',
  baseQuantity: '1',
  total: '36.90',
  ...overrides,
});

/** Bacon Seara no Assaí (2 compras) e no Spani, Bacon Aurora no Frios & Cia, hambúrguer em caixa. */
const PURCHASES: LinkedPurchase[] = [
  bacon({ purchaseKey: 'n11', quantity: '2', total: '73.80' }),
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
    quantity: '2',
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
    paidUnitPrice: '38.90',
    quantity: '2',
    baseQuantity: '36',
    total: '77.80',
    discount: '0.00',
  },
];

// 2026-12-21: "quanto paguei no kg do queijo nas últimas 2 compras?" e "onde o queijo foi mais barato?".
describe('buildPriceHistory', () => {
  it('menor preço pago no período, mesmo quando aquele mercado depois subiu', () => {
    const [row] = buildPriceHistory([
      bacon({ purchaseKey: 'n9', unitPrice: '36.90' }),
      bacon({
        purchaseKey: 'n2',
        unitPrice: '30.00',
        issuedAt: new Date('2026-10-01T12:00:00Z'),
      }),
    ]);

    expect(row.cheapest.paidPerUnit).toBe('36.9');
    expect(row.lowest).toMatchObject({
      paidPerUnit: '30',
      vendorName: 'Assaí',
      issuedAt: '2026-10-01T12:00:00.000Z',
    });
  });

  it('menor preço empatado: vale a compra mais recente', () => {
    const [row] = buildPriceHistory([
      bacon({ purchaseKey: 'n1', issuedAt: new Date('2026-11-01T12:00:00Z') }),
      bacon({ purchaseKey: 'n2', marketKey: 'v3', vendorName: 'Spani' }),
    ]);

    expect(row.lowest.vendorName).toBe('Spani');
  });

  it('compras uma a uma, da mais nova à mais antiga, com desconto e quantidade em unidades do insumo', () => {
    const [row] = buildPriceHistory([
      bacon({
        purchaseKey: 'g4',
        marketKey: 't4',
        vendorName: 'Feira',
        issuedAt: new Date('2026-11-01T12:00:00Z'),
        unitPrice: '75.00',
        baseQuantity: '2.5',
      }),
      bacon({ purchaseKey: 'n7', quantity: '3', paidUnitPrice: '33.00' }),
    ]);

    expect(row.lines).toEqual([
      expect.objectContaining({
        purchaseKey: 'n7',
        vendorName: 'Assaí',
        paidPerUnit: '33',
        quantity: '3',
      }),
      expect.objectContaining({
        purchaseKey: 'g4',
        vendorName: 'Feira',
        paidPerUnit: '30',
        quantity: '2.5',
      }),
    ]);
  });
});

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

  // 12/12: "qual o preço médio do queijo no mês?" — o quadro só tinha o último e o mais barato.
  it('preço médio = gasto ÷ unidades compradas (embalagens × unidades da embalagem)', () => {
    const [baconRow, burgerRow] = buildPriceBoard(PURCHASES);

    // Bacon: 2 + 1 + 2 + 1 kg por R$ 230,70. Hambúrguer: 2 caixas de 36 por R$ 77,80.
    expect(baconRow).toMatchObject({
      boughtQuantity: '6',
      averagePerUnit: '38.45',
    });
    expect(burgerRow).toMatchObject({
      boughtQuantity: '72',
      averagePerUnit: '1.0806',
    });
  });

  it('peso com 4 casas na nota vira milésimos (meio sobe) e o gasto entra pela quantidade do item', () => {
    const [row] = buildPriceBoard([
      bacon({
        purchaseKey: 'n1',
        quantity: '0.7325',
        unitPrice: '28.90',
        total: '21.17',
      }),
      bacon({
        purchaseKey: 'g2',
        marketKey: 't4',
        issuedAt: new Date('2026-11-01T12:00:00Z'),
        unitPrice: '75.00',
        baseQuantity: '2.5',
        total: '75.00',
      }),
    ]);

    // 0,733 + 2,5 kg por R$ 96,17.
    expect(row).toMatchObject({
      boughtQuantity: '3.233',
      averagePerUnit: '29.7464',
    });
  });

  it('sem unidade comprada, sem preço médio (nada de dividir por zero)', () => {
    const [row] = buildPriceBoard([
      bacon({ purchaseKey: 'n1', quantity: '0' }),
    ]);

    expect(row).toMatchObject({ boughtQuantity: '0', averagePerUnit: null });
  });

  // 2026-12-02: o dono esperava a compra mais recente primeiro, não a mais barata.
  it('ofertas (marca + mercado) com o último preço, da mais recente à mais antiga; o mais barato marcado', () => {
    const [baconRow] = buildPriceBoard(PURCHASES);

    expect(baconRow.offers).toEqual([
      {
        productName: 'Bacon Seara kg',
        vendorName: 'Assaí',
        paidPerUnit: '36.9',
        grossPerUnit: null,
        issuedAt: '2026-11-11T12:00:00.000Z',
        purchaseCount: 2,
        cheapest: true,
      },
      {
        productName: 'Bacon Aurora manta kg',
        vendorName: 'Frios & Cia',
        paidPerUnit: '41.9',
        grossPerUnit: null,
        issuedAt: '2026-11-05T12:00:00.000Z',
        purchaseCount: 1,
        cheapest: false,
      },
      {
        productName: 'bacon seara KG',
        vendorName: 'Spani',
        paidPerUnit: '38.5',
        grossPerUnit: null,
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

describe('buildPriceBoard pelo preço pago (desconto por item, 2026-12-19)', () => {
  it('pago por unidade pelo preço com desconto, o cheio só na compra com desconto e o gasto abatido', () => {
    const [row] = buildPriceBoard([
      bacon({
        purchaseKey: 'n20',
        issuedAt: new Date('2026-12-19T12:00:00Z'),
        unitPrice: '7.15',
        paidUnitPrice: '6.7900',
        quantity: '6',
        total: '42.90',
        discount: '2.16',
      }),
      bacon({
        purchaseKey: 'n19',
        marketKey: 'v3',
        vendorName: 'Spani',
        issuedAt: new Date('2026-12-18T12:00:00Z'),
        unitPrice: '7.00',
        quantity: '1',
        total: '7.00',
      }),
    ]);
    expect(row.last).toMatchObject({
      paidPerUnit: '6.79',
      grossPerUnit: '7.15',
    });
    expect(row.offers[1]).toMatchObject({
      paidPerUnit: '7',
      grossPerUnit: null,
    });
    expect(row.cheapest.paidPerUnit).toBe('6.79');
    expect(row.spent).toBe('47.74');
  });
});
