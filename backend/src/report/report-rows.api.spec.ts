import { FakePrismaForNightRows, NIGHT_METHODS } from './night-rows.fixture.js';
import { PrismaReportSource } from './prisma-report.source.js';

// Pela fonte do relatório: cobre as funções públicas e a delegação dela (Bloco 6, 2026-12-14).
const sourceOver = (fake: FakePrismaForNightRows) =>
  new PrismaReportSource(fake.asClient());

describe('linhas públicas do relatório da noite', () => {
  it('pedidos: dinheiro com 2 casas, partes do dividido e o cancelado à parte', async () => {
    const fake = new FakePrismaForNightRows();

    const orders = await sourceOver(fake).listOrders(12);

    expect(fake.queries[0].args).toMatchObject({ where: { closingId: 12 } });
    expect(orders[0]).toEqual({
      amount: '30.00',
      type: 'COUNTER',
      paymentMethodId: 1,
      paymentMode: null,
      deliveryFee: null,
      paymentParts: [],
      discount: '5.50',
      ifoodCommissionPercent: null,
    });
    expect(orders[1]).toMatchObject({
      deliveryFee: '5.00',
      paymentParts: [
        { paymentMethodId: 1, paymentMode: null, amount: '20.00' },
        { paymentMethodId: 2, paymentMode: 'PIX', amount: '25.50' },
      ],
    });
    expect(orders[2]).toMatchObject({
      ifoodCommissionPercent: '28.00',
      canceled: { dayNumber: 3, reason: 'cliente desistiu' },
    });
  });

  it('formas de pagamento: todas, na ordem do caixa', async () => {
    const fake = new FakePrismaForNightRows();

    const methods = await sourceOver(fake).listPaymentMethods();

    expect(methods).toEqual(NIGHT_METHODS);
    expect(fake.queries[0].args).toMatchObject({
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
    });
  });

  it('recebimentos de fiado: só os não estornados, com quem pagou e a noite do pedido', async () => {
    const fake = new FakePrismaForNightRows();

    const receipts = await sourceOver(fake).listFiadoPayments(12);

    expect(fake.queries[0].args).toMatchObject({
      where: { closingId: 12, canceledAt: null },
    });
    expect(receipts).toEqual([
      {
        amount: '20.00',
        extra: '1.50',
        paymentMethodId: 3,
        paymentMode: null,
        orderDayNumber: 4,
        orderBusinessDate: '2026-12-01',
        customerName: 'Ana',
      },
    ]);
  });
});
