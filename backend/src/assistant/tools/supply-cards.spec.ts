import { ForecastSupplyOrderTool } from './forecast-supply-order.tool.js';
import { GetStockStatusTool } from './get-stock-status.tool.js';
import { GetSupplyConsumptionTool } from './get-supply-consumption.tool.js';
import { GetSupplyPricesTool } from './get-supply-prices.tool.js';
import { FakeProductRecords } from './product-fakes.fixture.js';
import {
  consumptionCard,
  forecastCard,
  pricesCard,
  stockCard,
} from './supply-cards.js';
import { FakeSupplyCatalog } from './supply-fakes.fixture.js';
import {
  callWith,
  FakeConsumptionSource,
  FakePriceBoard,
  FakeStock,
  TODAY,
} from './tool-fakes.fixture.js';

const today = () => TODAY;
const catalog = new FakeSupplyCatalog();
const records = new FakeProductRecords();
const sales = new FakeConsumptionSource({ openNights: [], lines: [] });
const month = { periodo: { preset: 'este_mes' as const } };
const NOT_FOUND = { found: false as const, busca: 'nutella', suggestions: [] };

describe('cartões das ferramentas de insumo', () => {
  it('estoque: linhas e "deixei de fora", sem opção de período', async () => {
    const tool = new GetStockStatusTool(new FakeStock(), catalog);
    const output = await tool.handle(
      callWith({ busca: 'pão', filtro: 'todos' }),
    );

    const card = stockCard(output);

    expect(card?.body).toMatchObject({ kind: 'stock', leftOut: [] });
    expect(card?.body.kind === 'stock' && card.body.rows).toHaveLength(5);
    expect(card?.options).toEqual([]);
    expect(stockCard(NOT_FOUND)).toBeNull();
  });

  it('previsão: uma linha por insumo, sem opção', async () => {
    const tool = new ForecastSupplyOrderTool(
      sales,
      catalog,
      new FakeStock(),
      today,
    );
    const output = await tool.handle(
      callWith({ busca: 'pão', dias: ['sexta'] }),
    );

    expect(forecastCard(output)).toMatchObject({
      body: { kind: 'forecast' },
      options: [],
    });
    expect(forecastCard(NOT_FOUND)).toBeNull();
  });

  it('preços: período no cartão e os botões de período; sem compra, sem cartão', async () => {
    const tool = new GetSupplyPricesTool(
      new FakePriceBoard(),
      catalog,
      records,
      today,
    );
    const output = await tool.handle(callWith({ busca: 'queijo', ...month }));
    const none = await tool.handle(callWith({ busca: 'pão', ...month }));

    const card = pricesCard(output, TODAY);

    expect(card?.body).toMatchObject({
      kind: 'supply_prices',
      period: { label: 'este mês' },
    });
    expect(card?.options.map((option) => option.id).at(-1)).toBe('custom');
    expect(pricesCard(none, TODAY)).toBeNull();
  });

  it('consumo: só total e noites por insumo no cartão, com os botões de período', async () => {
    const tool = new GetSupplyConsumptionTool(sales, catalog, records, today);
    const output = await tool.handle(callWith({ busca: 'pão', ...month }));

    const card = consumptionCard(output, TODAY);

    expect(card?.body.kind).toBe('supply_consumption');
    if (card?.body.kind !== 'supply_consumption') return;
    expect(Object.keys(card.body.rows[0]).sort()).toEqual([
      'countUnit',
      'openNights',
      'supplyId',
      'supplyName',
      'total',
    ]);
    expect(card.options).toHaveLength(5);
    expect(consumptionCard(NOT_FOUND, TODAY)).toBeNull();
  });
});
