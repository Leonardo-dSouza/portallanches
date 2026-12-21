import { GetSalesBreakdownTool } from './get-sales-breakdown.tool.js';
import { FakeProductRecords } from './product-fakes.fixture.js';
import { callWith, FakeAnalytics, TODAY } from './tool-fakes.fixture.js';

function breakdownTool(analytics = new FakeAnalytics()) {
  const firstSale = new FakeProductRecords({ firstSaleDate: '2026-09-12' });
  return new GetSalesBreakdownTool(analytics, firstSale, () => TODAY);
}

describe('get_sales_breakdown', () => {
  it('bairro: o ranking da Análise e quantas entregas houve no período', async () => {
    const output = await breakdownTool().handle(callWith({ por: 'bairro' }));

    expect(output).toEqual({
      por: 'bairro',
      period: expect.objectContaining({ label: 'últimas 4 semanas' }),
      rows: [
        { neighborhood: 'Centro', deliveries: 7, revenue: '350.00' },
        { neighborhood: 'Vila Nova', deliveries: 3, revenue: '120.00' },
      ],
      deliveries: 10,
    });
  });

  it('dia: uma linha por noite aberta com o dia da semana; noite sem expediente fora', async () => {
    const output = await breakdownTool().handle(callWith({ por: 'dia' }));

    expect(output).toMatchObject({
      por: 'dia',
      rows: [
        {
          businessDate: '2026-12-11',
          weekday: 'sexta',
          orders: 60,
          revenue: '1800.00',
        },
        {
          businessDate: '2026-12-15',
          weekday: 'terca',
          orders: 40,
          revenue: '1200.00',
        },
      ],
      total: { orders: 100, revenue: '3000.00' },
    });
  });

  it('dia com mais de 31 dias: só os últimos 31, e o rótulo e as datas dizem isso', async () => {
    const analytics = new FakeAnalytics();

    const output = await breakdownTool(analytics).handle(
      callWith({
        por: 'dia',
        periodo: { de: '2026-10-01', ate: '2026-12-15' },
      }),
    );

    expect(analytics.ranges).toEqual([
      { from: '2026-11-15', to: '2026-12-15' },
    ]);
    expect(output.period).toEqual({
      from: '2026-11-15',
      to: '2026-12-15',
      label: 'últimos 31 dias do período',
      clamped: true,
    });
  });

  it('bairro não corta o período', async () => {
    const analytics = new FakeAnalytics();

    await breakdownTool(analytics).handle(
      callWith({
        por: 'bairro',
        periodo: { de: '2026-10-01', ate: '2026-12-15' },
      }),
    );

    expect(analytics.ranges).toEqual([
      { from: '2026-10-01', to: '2026-12-15' },
    ]);
  });
});
