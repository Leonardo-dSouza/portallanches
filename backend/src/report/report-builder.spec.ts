import type { ClosingRecord } from '../closing/closing.api.js';
import { buildClosingReport } from './report-builder.js';
import type { ReportOrderRow, ReportPaymentMethodRow } from './report.api.js';

const CLOSING: ClosingRecord = {
  id: 1,
  businessDate: '2026-09-22',
  status: 'OPEN',
  motoboyDailyRate: '40.00',
  closedById: null,
  closedAt: null,
  reopenedById: null,
  reopenedAt: null,
  notes: null,
  openingCash: null,
  openedById: null,
  openedAt: null,
  countedById: null,
  countedAt: null,
};
const METHODS: ReportPaymentMethodRow[] = [
  {
    id: 1,
    name: 'PIX',
    sortOrder: 0,
    isCardTerminal: false,
    isCash: false,
    isFiado: false,
    isIfood: false,
    active: true,
  },
  {
    id: 2,
    name: 'Dinheiro',
    sortOrder: 1,
    isCardTerminal: false,
    isCash: true,
    isFiado: false,
    isIfood: false,
    active: true,
  },
  {
    id: 3,
    name: 'Maquininha Ton',
    sortOrder: 2,
    isCardTerminal: true,
    isCash: false,
    isFiado: false,
    isIfood: false,
    active: true,
  },
  {
    id: 4,
    name: 'Fiado',
    sortOrder: 3,
    isCardTerminal: false,
    isCash: false,
    isFiado: true,
    isIfood: false,
    active: true,
  },
];
const order = (
  amount: string,
  paymentMethodId: number | null,
  fields: Partial<ReportOrderRow> = {},
): ReportOrderRow => ({
  amount,
  type: 'COUNTER',
  paymentMethodId,
  paymentMode: null,
  deliveryFee: '0.00',
  ...fields,
});
const ORDERS: ReportOrderRow[] = [
  order('30.10', 1),
  order('45.20', 1, { type: 'DELIVERY', deliveryFee: '3.00' }),
  order('20.00', 2, { type: 'DELIVERY', deliveryFee: '5.50' }),
];

function report(
  overrides: Partial<Parameters<typeof buildClosingReport>[0]> = {},
) {
  return buildClosingReport({
    closing: CLOSING,
    orders: ORDERS,
    expenseAmounts: ['120.00', '0.10'],
    paymentMethods: METHODS,
    fiadoPayments: [],
    ...overrides,
  });
}

describe('buildClosingReport', () => {
  it('iFood fica fora das vendas, das formas e da gaveta, no bloco próprio (2026-11-23)', () => {
    const ifoodMethod = { ...METHODS[0], id: 8, name: 'iFood', isIfood: true };
    const ifood = order('49.80', 8, {
      type: 'IFOOD',
      ifoodCommissionPercent: '28.00',
    });
    const canceled = order('24.90', 8, {
      type: 'IFOOD',
      ifoodCommissionPercent: '28.00',
      canceled: { dayNumber: 5, reason: 'cliente desistiu' },
    });
    const base = report();
    const result = report({
      orders: [...ORDERS, ifood, canceled],
      paymentMethods: [...METHODS, ifoodMethod],
    });
    expect(result.orders).toEqual(base.orders);
    expect(result.revenue).toBe(base.revenue);
    expect(result.byPaymentMethod).toEqual(base.byPaymentMethod);
    expect(result.drawer.toCount.map((m) => m.paymentMethodId)).not.toContain(
      8,
    );
    expect(result.ifood).toEqual({
      count: 1,
      gross: '49.80',
      commission: '13.94',
      net: '35.86',
    });
    expect(result.canceled.count).toBe(base.canceled.count + 1);
  });

  it('consumo interno vem à parte pelo custo, fora dos gastos e do faturamento (2026-10-23)', () => {
    const result = report({
      staffConsumptionCosts: [
        { cmvTotal: '15.57', missingCostCount: 0 },
        { cmvTotal: '6.15', missingCostCount: 1 },
      ],
    });

    expect(result.staffConsumption).toEqual({
      count: 2,
      cmvTotal: '21.72',
      missingCostCount: 1,
    });
    expect(result.expenses).toEqual({ count: 2, total: '120.10' });
    expect(result.orders.total).toBe('95.30');
  });

  it('sem os custos do consumo (noites do período) não traz o bloco', () => {
    expect(report().staffConsumption).toBeUndefined();
  });

  it('cancelados ficam fora de todas as somas e vêm contados à parte, com o motivo de cada um', () => {
    const result = report({
      orders: [
        ...ORDERS,
        order('99.00', 1, {
          type: 'DELIVERY',
          deliveryFee: '7.00',
          canceled: { dayNumber: 12, reason: 'Pedido duplicado' },
        }),
      ],
    });
    expect(result.orders).toEqual({ count: 3, total: '95.30' });
    expect(result.byPaymentMethod[0]).toMatchObject({
      name: 'PIX',
      ordersCount: 2,
    });
    expect(result.delivery).toEqual({ count: 2, feesTotal: '8.50' });
    expect(result.canceled).toEqual({
      count: 1,
      total: '99.00',
      orders: [{ dayNumber: 12, amount: '99.00', reason: 'Pedido duplicado' }],
    });
  });

  it('cancelados na ordem do número do dia', () => {
    const canceled = (dayNumber: number) =>
      order('5.00', 1, { canceled: { dayNumber, reason: 'Teste' } });
    const result = report({ orders: [canceled(9), canceled(3)] });
    expect(result.canceled.orders.map((o) => o.dayNumber)).toEqual([3, 9]);
  });

  it('fiado da noite: fica nos pedidos, mas fora do faturamento e das formas (2026-11-01)', () => {
    const result = report({ orders: [...ORDERS, order('40.00', 4)] });
    expect(result.orders).toEqual({ count: 4, total: '135.30' });
    expect(result.ordersWithoutFiado).toEqual({ count: 3, total: '95.30' });
    expect(result.revenue).toBe('95.30');
    expect(result.byPaymentMethod.map((m) => m.name)).toEqual([
      'PIX',
      'Dinheiro',
    ]);
  });

  it('a entrega fiada segue na taxa e no motoboy da noite da venda', () => {
    const delivered = order('40.00', 4, {
      type: 'DELIVERY',
      deliveryFee: '3.00',
    });
    const result = report({ orders: [delivered] });
    expect(result.delivery).toEqual({ count: 1, feesTotal: '3.00' });
    expect(result.motoboy.deliveryFees).toBe('3.00');
  });

  it('sem fiado, os Pedidos sem fiado são todos os pedidos (fora os cancelados)', () => {
    const result = report({
      orders: [
        ...ORDERS,
        order('9.00', 1, { canceled: { dayNumber: 4, reason: 'x' } }),
      ],
    });
    expect(result.ordersWithoutFiado).toEqual(result.orders);
  });

  it('recebido de fiado na noite: soma no faturamento e na forma, com o adicional (2026-11-01)', () => {
    const result = report({
      fiadoPayments: [
        {
          amount: '20.00',
          extra: '5.00',
          paymentMethodId: 1,
          paymentMode: null,
        },
        {
          amount: '4.00',
          extra: '1.00',
          paymentMethodId: 3,
          paymentMode: 'PIX',
        },
      ],
    });
    expect(result.fiadoReceived).toEqual({
      count: 2,
      total: '24.00',
      extra: '6.00',
      received: '30.00',
    });
    expect(result.revenue).toBe('125.30');
    expect(result.byPaymentMethod).toEqual([
      expect.objectContaining({ name: 'PIX', ordersCount: 3, total: '100.30' }),
      expect.objectContaining({ name: 'Dinheiro', total: '20.00' }),
      expect.objectContaining({
        name: 'Maquininha Ton',
        ordersCount: 1,
        total: '5.00',
        byMode: [{ mode: 'PIX', ordersCount: 1, total: '5.00' }],
      }),
    ]);
    // O recebido não é pedido: a contagem e a soma de pedidos não mudam.
    expect(result.orders).toEqual({ count: 3, total: '95.30' });
  });

  it('noite sem recebimento traz o recebido zerado', () => {
    expect(report().fiadoReceived).toEqual({
      count: 0,
      total: '0.00',
      extra: '0.00',
      received: '0.00',
    });
  });

  it('soma o total e a quantidade de pedidos', () => {
    expect(report().orders).toEqual({ count: 3, total: '95.30' });
  });

  it('segmenta por forma de pagamento, omitindo as sem pedidos', () => {
    expect(report().byPaymentMethod).toEqual([
      {
        paymentMethodId: 1,
        name: 'PIX',
        ordersCount: 2,
        total: '75.30',
        byMode: [],
      },
      {
        paymentMethodId: 2,
        name: 'Dinheiro',
        ordersCount: 1,
        total: '20.00',
        byMode: [],
      },
    ]);
  });

  it('maquininha vem com o subtotal de cada meio, na ordem crédito, débito, PIX', () => {
    const orders = [
      order('10.00', 3, { paymentMode: 'PIX' }),
      order('5.00', 3, { paymentMode: 'CREDIT' }),
      order('2.50', 3, { paymentMode: 'CREDIT' }),
    ];
    expect(report({ orders }).byPaymentMethod).toEqual([
      {
        paymentMethodId: 3,
        name: 'Maquininha Ton',
        ordersCount: 3,
        total: '17.50',
        byMode: [
          { mode: 'CREDIT', ordersCount: 2, total: '7.50' },
          { mode: 'PIX', ordersCount: 1, total: '10.00' },
        ],
      },
    ]);
  });

  it('conta entregas e soma as taxas', () => {
    expect(report().delivery).toEqual({ count: 2, feesTotal: '8.50' });
  });

  it('custo do motoboy = diária + taxas de entrega', () => {
    expect(report().motoboy).toEqual({
      dailyRate: '40.00',
      deliveryFees: '8.50',
      totalCost: '48.50',
    });
  });

  it('soma os gastos sem erro de ponto flutuante', () => {
    expect(report().expenses).toEqual({ count: 2, total: '120.10' });
  });

  it('dia sem movimento: zeros, sem expediente e sem diária do motoboy', () => {
    const empty = report({ orders: [], expenseAmounts: [] });
    expect(empty.orders).toEqual({ count: 0, total: '0.00' });
    expect(empty.byPaymentMethod).toEqual([]);
    expect(empty.noBusiness).toBe(true);
    expect(empty.motoboy).toEqual({
      dailyRate: '0.00',
      deliveryFees: '0.00',
      totalCost: '0.00',
    });
  });

  it('noite só com cancelados é sem expediente e não cobra a diária', () => {
    const onlyCanceled = report({
      orders: [
        order('40.00', 1, {
          canceled: { dayNumber: 1, reason: 'Lançado por engano' },
        }),
      ],
      expenseAmounts: [],
    });
    expect(onlyCanceled.noBusiness).toBe(true);
    expect(onlyCanceled.motoboy.dailyRate).toBe('0.00');
    expect(onlyCanceled.motoboy.totalCost).toBe('0.00');
  });

  it('noite ao vivo sem pedidos ainda não ganha a etiqueta sem expediente, mas a diária fica zero', () => {
    const live = report({ orders: [], isLive: true });
    expect(live.noBusiness).toBe(false);
    expect(live.motoboy.dailyRate).toBe('0.00');
    expect(live.motoboy.totalCost).toBe('0.00');
  });
});

describe('buildClosingReport com conta A pagar (card 8)', () => {
  const OPEN: ReportOrderRow = {
    amount: '35.20',
    type: 'COUNTER',
    paymentMethodId: null,
    paymentMode: null,
    deliveryFee: '0.00',
  };

  it('o A pagar fica fora do faturamento e vai para openAccounts', () => {
    const base = buildClosingReport({
      closing: CLOSING,
      orders: ORDERS,
      expenseAmounts: [],
      paymentMethods: METHODS,
      fiadoPayments: [],
    });
    const result = buildClosingReport({
      closing: CLOSING,
      orders: [...ORDERS, OPEN],
      expenseAmounts: [],
      paymentMethods: METHODS,
      fiadoPayments: [],
    });
    expect(result.revenue).toBe(base.revenue);
    expect(result.ordersWithoutFiado).toEqual(base.ordersWithoutFiado);
    expect(result.openAccounts).toEqual({ count: 1, total: '35.20' });
    expect(result.withoutPaymentMethod).toEqual({ count: 0, total: '0.00' });
  });
});

describe('buildClosingReport com pedidos importados (sem tipo, pagamento e taxa)', () => {
  const IMPORTED: ReportOrderRow = {
    amount: '36.40',
    type: null,
    paymentMethodId: null,
    paymentMode: null,
    deliveryFee: null,
  };

  it('conta o pedido no total e em "sem forma de pagamento"', () => {
    const result = buildClosingReport({
      closing: CLOSING,
      orders: [...ORDERS, IMPORTED],
      expenseAmounts: [],
      paymentMethods: METHODS,
      fiadoPayments: [],
    });
    expect(result.orders).toEqual({ count: 4, total: '131.70' });
    expect(result.revenue).toBe('131.70');
    expect(result.withoutPaymentMethod).toEqual({ count: 1, total: '36.40' });
  });

  it('não soma taxa nem conta entrega para pedido sem tipo', () => {
    const result = buildClosingReport({
      closing: CLOSING,
      orders: [IMPORTED],
      expenseAmounts: [],
      paymentMethods: METHODS,
      fiadoPayments: [],
    });
    expect(result.delivery).toEqual({ count: 0, feesTotal: '0.00' });
    expect(result.motoboy.deliveryFees).toBe('0.00');
    expect(result.byPaymentMethod).toEqual([]);
  });
});

describe('buildClosingReport com pagamento dividido (card 2, 2026-11-08)', () => {
  it('um pedido PIX 20 + Dinheiro 30 soma 20 no PIX e 30 no Dinheiro, ordersCount 1 em cada, splitOrdersCount 1, faturamento 50', () => {
    const splitOrder: ReportOrderRow = {
      amount: '50.00',
      type: 'COUNTER',
      paymentMethodId: 1,
      paymentMode: null,
      deliveryFee: '0.00',
      paymentParts: [
        { paymentMethodId: 1, paymentMode: null, amount: '20.00' },
        { paymentMethodId: 2, paymentMode: null, amount: '30.00' },
      ],
    };
    const result = buildClosingReport({
      closing: CLOSING,
      orders: [splitOrder],
      expenseAmounts: [],
      paymentMethods: METHODS,
      fiadoPayments: [],
    });
    expect(result.revenue).toBe('50.00');
    expect(result.splitOrdersCount).toBe(1);
    const pix = result.byPaymentMethod.find((m) => m.name === 'PIX');
    expect(pix).toEqual({
      paymentMethodId: 1,
      name: 'PIX',
      ordersCount: 1,
      total: '20.00',
      byMode: [],
    });
    const dinheiro = result.byPaymentMethod.find((m) => m.name === 'Dinheiro');
    expect(dinheiro).toEqual({
      paymentMethodId: 2,
      name: 'Dinheiro',
      ordersCount: 1,
      total: '30.00',
      byMode: [],
    });
  });
});

describe('buildClosingReport com desconto (card 23, 2026-12-30)', () => {
  it('conta os pedidos com desconto e soma, sem os cancelados', () => {
    const { discounts, revenue } = report({
      orders: [
        order('32.94', 1, { discount: '61.06' }),
        order('0.00', 2, { discount: '7.00' }),
        order('30.00', 1, { discount: '0.00' }),
        order('10.00', 1, {
          discount: '5.00',
          canceled: { dayNumber: 4, reason: 'desistiu' },
        }),
      ],
    });
    expect(discounts).toEqual({ count: 2, total: '68.06' });
    expect(revenue).toBe('62.94');
  });

  it('o brinde de R$ 0,00 não fica A pagar nem mexe na gaveta', () => {
    const gift = order('0.00', 2, { discount: '7.00' });
    const plain = report();
    const withGift = report({ orders: [...ORDERS, gift] });
    expect(withGift.openAccounts.count).toBe(0);
    expect(withGift.revenue).toBe(plain.revenue);
  });
});
