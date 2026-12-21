import { ForecastSupplyOrderTool } from '../../tools/forecast-supply-order.tool.js';
import { GetStockStatusTool } from '../../tools/get-stock-status.tool.js';
import { GetSupplyConsumptionTool } from '../../tools/get-supply-consumption.tool.js';
import { GetSupplyPricesTool } from '../../tools/get-supply-prices.tool.js';
import { FakeProductRecords } from '../../tools/product-fakes.fixture.js';
import { FakeSupplyCatalog } from '../../tools/supply-fakes.fixture.js';
import {
  callWith,
  FakeConsumptionSource,
  FakePriceHistory,
  FakeStock,
  TODAY,
} from '../../tools/tool-fakes.fixture.js';
import * as supply from './supply-schemas.js';

const today = () => TODAY;
const catalog = new FakeSupplyCatalog();
const records = new FakeProductRecords();
const sales = new FakeConsumptionSource({ openNights: [], lines: [] });
const month = { periodo: { preset: 'este_mes' as const } };

const messageOf = (parsed: { error?: { issues: { message: string }[] } }) =>
  parsed.error?.issues[0].message;

describe('entradas das ferramentas de insumo', () => {
  it('previsão e consumo exigem busca ou insumoId: erro com o que veio', () => {
    const parsed = supply.forecastOrderInput.safeParse({ dias: ['sexta'] });

    expect(messageOf(parsed)).toBe(
      'Entrada {"dias":["sexta"]} sem busca nem insumoId: esperado { busca } ou { insumoId }',
    );
    expect(supply.supplyConsumptionInput.safeParse(month).success).toBe(false);
  });

  it('os dois juntos valem nas quatro: é o clique numa sugestão, a busca vira apelido', () => {
    const both = { busca: 'pão', insumoId: 10 };
    const inputs = [
      supply.forecastOrderInput.safeParse({ ...both, dias: ['sexta'] }),
      supply.supplyConsumptionInput.safeParse({ ...both, ...month }),
      supply.stockStatusInput.safeParse({ ...both, filtro: 'todos' }),
      supply.supplyPricesInput.safeParse({ ...both, ...month }),
    ];

    expect(inputs.every((parsed) => parsed.success)).toBe(true);
  });

  it('últimas compras sem insumo é erro: seriam as de todos', () => {
    const parsed = supply.supplyPricesInput.safeParse({ ultimasCompras: 2 });

    expect(messageOf(parsed)).toContain('sem busca nem insumoId');
  });

  it('estoque e preços sem busca nem id valem (listam tudo)', () => {
    expect(supply.stockStatusInput.safeParse({ filtro: 'todos' }).success).toBe(
      true,
    );
    expect(supply.supplyPricesInput.safeParse(month).success).toBe(true);
  });
});

describe('saídas das ferramentas de insumo', () => {
  it('achado e não achado passam no schema estrito', async () => {
    const forecast = new ForecastSupplyOrderTool(
      sales,
      catalog,
      new FakeStock(),
      today,
    );
    const consumption = new GetSupplyConsumptionTool(
      sales,
      catalog,
      records,
      today,
    );
    const stock = new GetStockStatusTool(new FakeStock(), catalog);
    const prices = new GetSupplyPricesTool(
      new FakePriceHistory(),
      catalog,
      records,
      today,
    );

    for (const busca of ['pão', 'nutella']) {
      const outputs = [
        supply.forecastOrderOutput.safeParse(
          await forecast.handle(callWith({ busca, dias: ['sexta' as const] })),
        ),
        supply.supplyConsumptionOutput.safeParse(
          await consumption.handle(callWith({ busca, ...month })),
        ),
        supply.stockStatusOutput.safeParse(
          await stock.handle(callWith({ busca, filtro: 'todos' as const })),
        ),
        supply.supplyPricesOutput.safeParse(
          await prices.handle(callWith({ busca, ...month })),
        ),
      ];
      expect(outputs.map((parsed) => parsed.error?.message)).toEqual([
        undefined,
        undefined,
        undefined,
        undefined,
      ]);
    }
  });
});
