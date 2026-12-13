import type { ConsumedLine } from '../contracts/consumption-source.js';
import { FindSupplyTool } from './find-supply.tool.js';
import { ForecastSupplyOrderTool } from './forecast-supply-order.tool.js';
import { GetStockStatusTool } from './get-stock-status.tool.js';
import { GetSupplyConsumptionTool } from './get-supply-consumption.tool.js';
import { GetSupplyPricesTool } from './get-supply-prices.tool.js';
import {
  callWith,
  FakeConsumptionSource,
  FakeCostSheet,
  FakePriceBoard,
  FakeStock,
  PAO,
  SUPPLIES,
  TODAY,
} from './tool-fakes.fixture.js';

const today = () => TODAY;
const line = (
  businessDate: string,
  productId: number,
  quantity: number,
): ConsumedLine => ({
  businessDate,
  productId,
  quantity,
  removedSupplyIds: [],
});
// Produto 1 leva 1 pão; o combo 2 leva dois do produto 1.
const HISTORY = {
  openNights: ['2026-12-04', '2026-12-05', '2026-12-11'],
  lines: [
    line('2026-12-04', 2, 17),
    line('2026-12-05', 1, 8),
    line('2026-12-11', 1, 30),
    line('2026-12-10', 1, 99),
  ],
};

describe('find_supply', () => {
  it('acha sem acento, todas as palavras, o nome mais curto primeiro', async () => {
    const tool = new FindSupplyTool(new FakeCostSheet());

    const both = await tool.handle(callWith({ busca: 'pao' }));
    const one = await tool.handle(callWith({ busca: 'PÃO hamburguer' }));

    expect(both.matches.map((match) => match.supplyId)).toEqual([11, PAO]);
    expect(one.matches).toEqual([
      { supplyId: PAO, name: 'Pão de hambúrguer', countUnit: 'un' },
    ]);
  });

  it('mais de 10 candidatos: devolve 10 e marca truncated', async () => {
    const many = Array.from({ length: 12 }, (_, index) => ({
      ...SUPPLIES[0],
      id: 100 + index,
    }));
    const tool = new FindSupplyTool(new FakeCostSheet(many));

    const output = await tool.handle(callWith({ busca: 'pão' }));

    expect(output.matches).toHaveLength(10);
    expect(output.truncated).toBe(true);
  });
});

describe('get_supply_consumption', () => {
  it('consumo por noite aberta (combo conta os pães dos itens) e média por dia', async () => {
    const sales = new FakeConsumptionSource(HISTORY);
    const tool = new GetSupplyConsumptionTool(
      sales,
      new FakeCostSheet(),
      today,
    );

    const output = await tool.handle(
      callWith({ insumoId: PAO, periodo: { preset: 'ultimas_4_semanas' } }),
    );

    expect(sales.ranges).toEqual([{ from: '2026-11-19', to: '2026-12-16' }]);
    expect(output).toMatchObject({
      supplyName: 'Pão de hambúrguer',
      countUnit: 'un',
      openNights: 3,
      total: 72,
    });
    expect(output.perNight[0]).toEqual({
      businessDate: '2026-12-04',
      weekday: 'sexta',
      quantity: 34,
    });
    expect(output.averageByWeekday).toEqual([
      { weekday: 'sexta', nights: 2, average: 32 },
      { weekday: 'sabado', nights: 1, average: 8 },
    ]);
  });

  it('insumo que não existe: erro que manda usar find_supply', async () => {
    const tool = new GetSupplyConsumptionTool(
      new FakeConsumptionSource(HISTORY),
      new FakeCostSheet(),
      today,
    );

    await expect(
      tool.handle(callWith({ insumoId: 99, periodo: { preset: 'hoje' } })),
    ).rejects.toThrow('Insumo 99 não existe');
  });
});

describe('forecast_supply_order', () => {
  it('4 semanas antes de hoje, sexta repetida conta uma vez, desconta o saldo', async () => {
    const sales = new FakeConsumptionSource(HISTORY);
    const tool = new ForecastSupplyOrderTool(
      sales,
      new FakeCostSheet(),
      new FakeStock(),
      today,
    );

    const output = await tool.handle(
      callWith({ insumoId: PAO, dias: ['sexta', 'sexta'] }),
    );

    expect(sales.ranges).toEqual([{ from: '2026-11-18', to: '2026-12-15' }]);
    expect(output.days).toHaveLength(1);
    expect(output.days[0]).toMatchObject({
      businessDate: '2026-12-18',
      weekday: 'sexta',
      average: 32,
    });
    expect(output.days[0].samples.map((sample) => sample.quantity)).toEqual([
      34, 30,
    ]);
    // 32 + 10% = 35,2; menos o saldo de 20 = 15,2 → 16.
    expect(output).toMatchObject({
      expected: 32,
      withMargin: 35.2,
      balance: 20,
      balanceKnown: true,
      toOrder: 16,
    });
  });

  it('insumo sem controle de estoque: saldo 0 e balanceKnown falso', async () => {
    const tool = new ForecastSupplyOrderTool(
      new FakeConsumptionSource(HISTORY),
      new FakeCostSheet(),
      new FakeStock([]),
      today,
    );

    const output = await tool.handle(
      callWith({ insumoId: PAO, dias: ['sexta'] }),
    );

    expect(output).toMatchObject({
      balance: 0,
      balanceKnown: false,
      toOrder: 36,
    });
  });
});

describe('get_stock_status', () => {
  it.each([
    ['abaixo_do_minimo', [PAO]],
    ['sem_saldo', [30]],
    ['vencendo', [31]],
    ['todos', [PAO, 30, 31]],
  ] as const)('filtro %s', async (filtro, ids) => {
    const tool = new GetStockStatusTool(new FakeStock());

    const output = await tool.handle(callWith({ filtro, insumoId: null }));

    expect(output.items.map((item) => item.supplyId)).toEqual(ids);
  });

  it('um insumo só, sem o último movimento (quem lançou)', async () => {
    const tool = new GetStockStatusTool(new FakeStock());

    const output = await tool.handle(
      callWith({ filtro: 'todos', insumoId: PAO }),
    );

    expect(output.total).toBe(1);
    expect(Object.keys(output.items[0])).not.toContain('lastMovement');
  });
});

describe('get_supply_prices', () => {
  it('filtra pelo insumo e não repassa as ofertas', async () => {
    const purchases = new FakePriceBoard();
    const tool = new GetSupplyPricesTool(purchases, today);

    const output = await tool.handle(
      callWith({ insumoId: 12, periodo: { preset: 'mes_passado' } }),
    );

    expect(purchases.ranges).toEqual([
      { from: '2026-11-01', to: '2026-11-30' },
    ]);
    expect(output.supplies).toHaveLength(1);
    expect(output.supplies[0].last.paidPerUnit).toBe('34.64');
    // 12/12: o dono pergunta o preço médio do insumo no mês, não só o último.
    expect(output.supplies[0]).toMatchObject({
      boughtQuantity: '73.1',
      averagePerUnit: '34.6375',
    });
    expect(Object.keys(output.supplies[0])).not.toContain('offers');
  });
});
