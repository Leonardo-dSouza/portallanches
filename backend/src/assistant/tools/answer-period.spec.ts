import { answerPeriodOf } from './answer-period.js';
import { FakeProductRecords } from './product-fakes.fixture.js';

describe('answerPeriodOf', () => {
  it('"desde o início" lê a primeira venda; os outros períodos não', async () => {
    const records = new FakeProductRecords({ firstSaleDate: '2026-09-12' });

    const since = await answerPeriodOf(
      { preset: 'desde_o_inicio' },
      '2026-12-20',
      records,
    );
    const month = await answerPeriodOf({ mes: 11 }, '2026-12-20', records);

    expect(since.from).toBe('2026-09-12');
    expect(month).toMatchObject({
      from: '2026-11-01',
      label: 'novembro de 2026',
    });
    expect(records.firstSaleReads).toBe(1);
  });

  it('sem período: últimas 4 semanas', async () => {
    const period = await answerPeriodOf(
      undefined,
      '2026-12-20',
      new FakeProductRecords(),
    );

    expect(period.label).toBe('últimas 4 semanas');
  });
});
