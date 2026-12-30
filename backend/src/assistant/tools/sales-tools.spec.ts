import { FakeProductRecords } from './product-fakes.fixture.js';
import { GetExpensesSummaryTool } from './get-expenses-summary.tool.js';
import { GetSalesByWeekdayTool } from './get-sales-by-weekday.tool.js';
import { GetSalesSummaryTool } from './get-sales-summary.tool.js';
import { GetTopProductsTool } from './get-top-products.tool.js';
import {
  callWith,
  FakeAnalytics,
  FakePeriodReports,
  TODAY,
} from './tool-fakes.fixture.js';

const today = () => TODAY;
const firstSale = new FakeProductRecords({ firstSaleDate: '2026-09-12' });
const thisMonth = { periodo: { preset: 'este_mes' as const } };

describe('ferramentas de vendas e gastos', () => {
  it('get_sales_summary: período pronto vira datas; totais, comparação e iFood à parte', async () => {
    const analytics = new FakeAnalytics();
    const tool = new GetSalesSummaryTool(
      analytics,
      new FakePeriodReports(),
      firstSale,
      today,
    );

    const output = await tool.handle(callWith(thisMonth));

    expect(analytics.ranges).toEqual([
      { from: '2026-12-01', to: '2026-12-16' },
    ]);
    expect(output.totals.revenue).toBe('3000.00');
    expect(output.previous.totals.revenue).toBe('2500.00');
    expect(output.changePercent.revenue).toBe('20.0');
    expect(output.ifood).toEqual({
      orders: 12,
      gross: '480.00',
      commission: '96.00',
      net: '384.00',
    });
  });

  it('get_sales_summary: o que entrou por forma de pagamento, com o meio da maquininha', async () => {
    const tool = new GetSalesSummaryTool(
      new FakeAnalytics(),
      new FakePeriodReports(),
      firstSale,
      today,
    );

    const output = await tool.handle(callWith(thisMonth));

    expect(output.payments).toEqual({
      byMethod: [
        { name: 'Dinheiro', orders: 40, total: '1200.00', byMode: [] },
        {
          name: 'Maquininha',
          orders: 60,
          total: '1800.00',
          byMode: [
            { mode: 'CREDIT', orders: 20, total: '700.00' },
            { mode: 'PIX', orders: 40, total: '1100.00' },
          ],
        },
      ],
      withoutMethod: { orders: 2, total: '50.00' },
    });
  });

  it('get_sales_summary: quanto foi dado de desconto (card 23)', async () => {
    const tool = new GetSalesSummaryTool(
      new FakeAnalytics(),
      new FakePeriodReports(),
      firstSale,
      today,
    );
    const output = await tool.handle(callWith(thisMonth));
    expect(output.discounts).toEqual({ orders: 3, total: '61.06' });
  });

  it('get_sales_by_weekday: dia da semana pelo nome', async () => {
    const tool = new GetSalesByWeekdayTool(
      new FakeAnalytics(),
      firstSale,
      today,
    );

    const output = await tool.handle(callWith(thisMonth));

    expect(output.weekdays).toEqual([
      {
        weekday: 'sexta',
        nights: 4,
        orders: 200,
        revenue: '6000.00',
        averageOrders: '50.0',
        averageRevenue: '1500.00',
      },
    ]);
  });

  it('get_top_products: ranking e categorias sem a lista aninhada nem ids', async () => {
    const tool = new GetTopProductsTool(new FakeAnalytics(), firstSale, today);

    const output = await tool.handle(callWith(thisMonth));

    expect(output.topProducts).toEqual([
      {
        name: 'X Bacon',
        categoryName: 'Lanches',
        quantity: 120,
        revenue: '3600.00',
      },
    ]);
    expect(output.byCategory).toEqual([
      { categoryName: 'Lanches', quantity: 300, revenue: '9000.00' },
    ]);
  });

  it('get_expenses_summary: total, todos os tipos e o motoboy à parte', async () => {
    const tool = new GetExpensesSummaryTool(
      new FakeAnalytics(),
      new FakePeriodReports(),
      firstSale,
      today,
    );

    const output = await tool.handle(callWith({ periodo: { mes: 11 } }));

    expect(output).toEqual({
      period: {
        from: '2026-11-01',
        to: '2026-11-30',
        label: 'novembro de 2026',
        clamped: false,
      },
      expenses: {
        count: 5,
        total: '1250.00',
        byType: [
          { name: 'Assaí', count: 3, total: '1000.00' },
          { name: 'Gás', count: 2, total: '250.00' },
        ],
      },
      motoboy: {
        dailyRates: '300.00',
        deliveryFees: '200.00',
        totalCost: '500.00',
      },
    });
  });

  it('sem período: as últimas 4 semanas, com o rótulo do cartão', async () => {
    const analytics = new FakeAnalytics();
    const tool = new GetSalesByWeekdayTool(analytics, firstSale, today);

    const output = await tool.handle(callWith({}));

    expect(output.period).toEqual({
      from: '2026-11-19',
      to: '2026-12-16',
      label: 'últimas 4 semanas',
      clamped: false,
    });
    expect(analytics.ranges).toEqual([
      { from: '2026-11-19', to: '2026-12-16' },
    ]);
  });
});
