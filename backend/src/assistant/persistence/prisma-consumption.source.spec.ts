import type { PrismaClient } from '../../generated/prisma/client.js';
import {
  PrismaConsumptionSource,
  toConsumptionHistory,
  type ClosingRow,
  type ProductRecipeRow,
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

const decimal = (value: string) => ({ toString: () => value });

/** X Bacon Salada Promo (desativado depois da promoção) e um combo que leva dois dele. */
const PRODUCT_ROWS: ProductRecipeRow[] = [
  {
    id: 162,
    components: [{ supplyId: 20, quantity: decimal('1') }],
    bundleItems: [],
  },
  { id: 7, components: [], bundleItems: [{ itemProductId: 162, quantity: 2 }] },
];

/** Prisma falso: guarda os argumentos das consultas e devolve linhas fixas. */
class FakeConsumptionPrisma {
  readonly productQueries: unknown[] = [];

  readonly dailyClosing = {
    findMany: async (): Promise<ClosingRow[]> => [
      {
        businessDate: new Date('2026-11-27T00:00:00.000Z'),
        orders: [{ items: [item(162, 4)] }],
        staffConsumptions: [],
      },
    ],
  };

  readonly product = {
    findMany: async (args: unknown): Promise<ProductRecipeRow[]> => {
      this.productQueries.push(args);
      return PRODUCT_ROWS;
    },
  };
}

describe('PrismaConsumptionSource', () => {
  // 12/12: a composição vinha da planilha de custos, que só tem produtos ativos; as promoções
  // desativadas contavam zero pão nas noites em que venderam (sexta 27/11: 4 em vez de 15).
  it('traz a composição de todos os produtos, inclusive os desativados', async () => {
    const prisma = new FakeConsumptionPrisma();
    const source = new PrismaConsumptionSource(
      prisma as unknown as PrismaClient,
    );

    const history = await source.history('2026-11-20', '2026-11-27');

    expect(history.lines).toHaveLength(1);
    expect(history.recipes).toEqual([
      {
        id: 162,
        components: [{ supplyId: 20, quantity: '1' }],
        bundleItems: [],
      },
      { id: 7, components: [], bundleItems: [{ productId: 162, quantity: 2 }] },
    ]);
    expect(prisma.productQueries[0]).not.toHaveProperty('where');
  });
});
