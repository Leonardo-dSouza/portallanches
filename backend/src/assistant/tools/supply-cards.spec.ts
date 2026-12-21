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
  FakePriceHistory,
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

    const card = stockCard(output, { busca: 'pão' });

    expect(card?.body).toMatchObject({ kind: 'stock', leftOut: [] });
    expect(card?.body.kind === 'stock' && card.body.rows).toHaveLength(5);
    expect(card?.options).toEqual([]);
    expect(stockCard(NOT_FOUND, {})).toBeNull();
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

    expect(forecastCard(output, { busca: 'pão' })).toMatchObject({
      body: { kind: 'forecast' },
      options: [],
    });
    expect(forecastCard(NOT_FOUND, {})).toBeNull();
  });

  it('preços: período no cartão e os botões de período; sem compra, sem cartão', async () => {
    const tool = new GetSupplyPricesTool(
      new FakePriceHistory(),
      catalog,
      records,
      today,
    );
    const output = await tool.handle(callWith({ busca: 'queijo', ...month }));
    const none = await tool.handle(callWith({ busca: 'pão', ...month }));

    const card = pricesCard(output, { busca: 'queijo' }, TODAY);

    expect(card?.body).toMatchObject({
      kind: 'supply_prices',
      period: { label: 'este mês' },
    });
    expect(card?.options.map((option) => option.id).at(-1)).toBe('custom');
    expect(pricesCard(none, { busca: 'pão' }, TODAY)).toBeNull();
  });

  it('últimas compras: cartão com as compras e o menor preço, uma linha por insumo', async () => {
    const tool = new GetSupplyPricesTool(
      new FakePriceHistory(),
      catalog,
      records,
      today,
    );
    const input = { busca: 'queijo', ultimasCompras: 1, ...month };

    const card = pricesCard(await tool.handle(callWith(input)), input, TODAY);

    expect(card?.body).toMatchObject({
      kind: 'supply_purchases',
      rows: [
        {
          supplyName: 'Queijo mussarela',
          countUnit: 'kg',
          lowest: { paidPerUnit: '29.9' },
          purchases: [{ paidPerUnit: '34.64' }, { paidPerUnit: '39.9' }],
        },
      ],
    });
    expect(card?.options).toHaveLength(5);
  });

  it('não achou: as sugestões viram botões de insumo; sem sugestão, sem cartão', () => {
    const suggestions = [
      { id: 24, name: 'Leite em Pó', category: 'Doces', active: true },
    ];
    const missing = {
      found: false as const,
      busca: 'leite ninho',
      suggestions,
    };
    const expected = {
      body: { kind: 'supply_not_found', query: 'leite ninho', suggestions },
      options: [
        {
          id: 'suggest-24',
          kind: 'include',
          label: 'Leite em Pó',
          productIds: [24],
          itemKind: 'SUPPLY',
        },
      ],
    };

    const target = { busca: 'leite ninho' };
    expect(stockCard(missing, target)).toEqual(expected);
    expect(forecastCard(missing, target)).toEqual(expected);
    expect(pricesCard(missing, target, TODAY)).toEqual(expected);
    expect(consumptionCard(missing, target, TODAY)).toEqual(expected);
    expect(stockCard({ ...missing, suggestions: [] }, target)).toBeNull();
  });

  it('escolheu a sugestão (busca e insumoId): os quatro oferecem "Lembrar que …"', async () => {
    const target = { busca: 'mucarela', insumoId: 12 };
    const [stock, forecast, prices, consumption] = await Promise.all([
      new GetStockStatusTool(new FakeStock(), catalog).handle(
        callWith({ ...target, filtro: 'todos' as const }),
      ),
      new ForecastSupplyOrderTool(
        sales,
        catalog,
        new FakeStock(),
        today,
      ).handle(callWith({ ...target, dias: ['sexta' as const] })),
      new GetSupplyPricesTool(
        new FakePriceHistory(),
        catalog,
        records,
        today,
      ).handle(callWith({ ...target, ...month })),
      new GetSupplyConsumptionTool(sales, catalog, records, today).handle(
        callWith({ ...target, ...month }),
      ),
    ]);

    const cards = [
      stockCard(stock, target),
      forecastCard(forecast, target),
      pricesCard(prices, target, TODAY),
      consumptionCard(consumption, target, TODAY),
    ];

    for (const card of cards) {
      expect(card?.options.at(-1)).toMatchObject({
        kind: 'remember_alias',
        label: 'Lembrar que mucarela é Queijo mussarela',
        itemKind: 'SUPPLY',
        itemIds: [12],
      });
    }
  });

  it('consumo: só total e noites por insumo no cartão, com os botões de período', async () => {
    const tool = new GetSupplyConsumptionTool(sales, catalog, records, today);
    const output = await tool.handle(callWith({ busca: 'pão', ...month }));

    const card = consumptionCard(output, { busca: 'pão' }, TODAY);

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
    expect(consumptionCard(NOT_FOUND, {}, TODAY)).toBeNull();
  });
});
