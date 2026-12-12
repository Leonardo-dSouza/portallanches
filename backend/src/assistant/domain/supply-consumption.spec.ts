import {
  averageByWeekday,
  dailySupplyConsumption,
  type ConsumedLine,
  type RecipeBook,
} from './supply-consumption.js';

const PAO = 10;
const QUEIJO = 11;
// X Salada: 1 pão + 0,05 kg de queijo; Combo: o X Salada e mais nada de pão; Pão Brioche (escolha): 1 pão.
const RECIPES: RecipeBook = new Map([
  [
    1,
    [
      { supplyId: PAO, milli: 1000 },
      { supplyId: QUEIJO, milli: 50 },
    ],
  ],
  [2, [{ supplyId: PAO, milli: 1000 }]],
  [3, [{ supplyId: QUEIJO, milli: 30 }]],
]);

const line = (
  businessDate: string,
  productId: number,
  quantity: number,
  removedSupplyIds: number[] = [],
): ConsumedLine => ({ businessDate, productId, quantity, removedSupplyIds });

describe('dailySupplyConsumption', () => {
  it('soma composição × quantidade por noite, só do insumo pedido', () => {
    const lines = [
      line('2026-12-11', 1, 3),
      line('2026-12-11', 2, 2),
      line('2026-12-11', 3, 5),
    ];

    const daily = dailySupplyConsumption(lines, RECIPES, PAO, ['2026-12-11']);

    expect(daily).toEqual([{ businessDate: '2026-12-11', milli: 5000 }]);
  });

  it('linha com o insumo retirado não conta; produto sem composição não conta', () => {
    const lines = [line('2026-12-11', 1, 2, [PAO]), line('2026-12-11', 99, 4)];

    const daily = dailySupplyConsumption(lines, RECIPES, PAO, ['2026-12-11']);

    expect(daily).toEqual([{ businessDate: '2026-12-11', milli: 0 }]);
  });

  it('só as noites abertas: aberta sem venda é 0, noite sem expediente fica fora', () => {
    const lines = [line('2026-12-10', 1, 1), line('2026-12-12', 1, 4)];

    const daily = dailySupplyConsumption(lines, RECIPES, PAO, [
      '2026-12-11',
      '2026-12-12',
    ]);

    expect(daily).toEqual([
      { businessDate: '2026-12-11', milli: 0 },
      { businessDate: '2026-12-12', milli: 4000 },
    ]);
  });
});

describe('averageByWeekday', () => {
  it('média por dia da semana sobre as noites abertas, domingo = 0', () => {
    const daily = [
      { businessDate: '2026-12-04', milli: 40_000 },
      { businessDate: '2026-12-11', milli: 50_000 },
      { businessDate: '2026-12-06', milli: 31_000 },
    ];

    expect(averageByWeekday(daily)).toEqual([
      { weekday: 0, nights: 1, averageMilli: 31_000 },
      { weekday: 5, nights: 2, averageMilli: 45_000 },
    ]);
  });
});
