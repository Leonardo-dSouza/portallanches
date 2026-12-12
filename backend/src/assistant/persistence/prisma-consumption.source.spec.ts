import {
  toConsumptionHistory,
  type ClosingRow,
} from './prisma-consumption.source.js';

const item = (productId: number, quantity: number, removals: unknown = []) => ({
  productId,
  quantity,
  removals,
});

describe('toConsumptionHistory', () => {
  it('noite com pedido é aberta; só consumo interno não abre a noite, mas as linhas contam', () => {
    const rows: ClosingRow[] = [
      {
        businessDate: new Date('2026-12-11T00:00:00.000Z'),
        orders: [{ items: [item(1, 2), item(5, 2)] }],
        staffConsumptions: [{ items: [item(1, 1)] }],
      },
      {
        businessDate: new Date('2026-12-14T00:00:00.000Z'),
        orders: [],
        staffConsumptions: [{ items: [item(1, 1)] }],
      },
    ];

    const history = toConsumptionHistory(rows);

    expect(history.openNights).toEqual(['2026-12-11']);
    expect(
      history.lines.map((line) => [
        line.businessDate,
        line.productId,
        line.quantity,
      ]),
    ).toEqual([
      ['2026-12-11', 1, 2],
      ['2026-12-11', 5, 2],
      ['2026-12-11', 1, 1],
      ['2026-12-14', 1, 1],
    ]);
  });

  it('retiradas viram ids de insumo; jsonb fora do formato vira lista vazia', () => {
    const rows: ClosingRow[] = [
      {
        businessDate: new Date('2026-12-11T00:00:00.000Z'),
        orders: [
          {
            items: [
              item(1, 1, [
                { supplyId: 10, supplyName: 'Pão' },
                { supplyName: 'sem id' },
              ]),
              item(2, 1, { supplyId: 10 }),
            ],
          },
        ],
        staffConsumptions: [],
      },
    ];

    const [withRemoval, odd] = toConsumptionHistory(rows).lines;

    expect(withRemoval.removedSupplyIds).toEqual([10]);
    expect(odd.removedSupplyIds).toEqual([]);
  });
});
