import {
  GetSalesByMonthTool,
  salesByMonthCard,
  type SalesByMonthInput,
} from './get-sales-by-month.tool.js';
import { FakeProductRecords } from './product-fakes.fixture.js';
import {
  callWith,
  FakeAnalytics,
  FakePeriodReports,
  PII,
  TODAY,
} from './tool-fakes.fixture.js';

function setup(firstSaleDate: string | null = '2026-09-12') {
  const analytics = new FakeAnalytics();
  const records = new FakeProductRecords({ firstSaleDate });
  const tool = new GetSalesByMonthTool(
    analytics,
    new FakePeriodReports(),
    records,
    () => TODAY,
  );
  const run = (input: SalesByMonthInput) => tool.handle(callWith(input));
  return { analytics, run };
}

describe('GetSalesByMonthTool', () => {
  it('sem intervalo: os últimos 6 meses, um relatório por mês, o atual até hoje', async () => {
    const { analytics, run } = setup();

    const output = await run({});

    expect(output.rows.map((row) => row.month)).toEqual([
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
      '2026-11',
      '2026-12',
    ]);
    expect(analytics.ranges[0]).toEqual({
      from: '2026-07-01',
      to: '2026-07-31',
    });
    expect(analytics.ranges.at(-1)).toEqual({ from: '2026-12-01', to: TODAY });
  });

  it('cada mês com faturamento, pedidos, formas de pagamento e iFood bruto, como o resumo', async () => {
    const { run } = setup();

    const output = await run({ deMes: '2026-11', ateMes: '2026-11' });

    expect(output.rows).toEqual([
      {
        month: '2026-11',
        revenue: '3000.00',
        orders: 100,
        byPayment: [
          { method: 'Dinheiro', total: '1200.00' },
          { method: 'Maquininha', total: '1800.00' },
        ],
        ifoodGross: '480.00',
      },
    ]);
  });

  it('média só de outubro e novembro (primeira venda em 12/09, dezembro corrente)', async () => {
    const { run } = setup();

    const output = await run({ deMes: '2026-09' });

    expect(output.averagedMonths).toEqual(['2026-10', '2026-11']);
    expect(output.closedMonthsAverage).toEqual({
      revenue: '3000.00',
      orders: 100,
    });
    expect(output.total).toEqual({ revenue: '12000.00', orders: 400 });
    expect(output.clamped).toBe(false);
  });

  it('cartão: a série inteira e os botões de 3 meses, 6 meses e desde o início', async () => {
    const { run } = setup();
    const output = await run({});

    const card = salesByMonthCard(output, TODAY, '2026-09-12');

    expect(card.body).toMatchObject({
      kind: 'monthly_sales',
      rows: output.rows,
    });
    expect(card.options.map((option) => option.label)).toEqual([
      'Últimos 3 meses',
      'Últimos 6 meses',
      'Desde o início',
    ]);
  });

  it('saída não leva dado de cliente', async () => {
    const { run } = setup();

    const text = JSON.stringify(await run({}));

    for (const secret of PII) expect(text).not.toContain(secret);
  });
});
