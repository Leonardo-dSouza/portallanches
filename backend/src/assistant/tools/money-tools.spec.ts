import { GetFiadoTotalsTool } from './get-fiado-totals.tool.js';
import { GetProductCostsTool } from './get-product-costs.tool.js';
import {
  callWith,
  FakeCostSheet,
  FakeOpenFiado,
} from './tool-fakes.fixture.js';

describe('get_product_costs', () => {
  it('abaixo da meta e busca sem acento', async () => {
    const tool = new GetProductCostsTool(new FakeCostSheet());

    const below = await tool.handle(
      callWith({ filtro: 'abaixo_da_meta', busca: null }),
    );
    const bacon = await tool.handle(
      callWith({ filtro: 'todos', busca: 'BACON' }),
    );

    expect(below.products.map((row) => row.name)).toEqual(['X Salada']);
    expect(bacon.products.map((row) => row.name)).toEqual(['X Bacon']);
  });
});

describe('get_fiado_totals', () => {
  it('só quantidade de clientes e total em aberto', async () => {
    const tool = new GetFiadoTotalsTool(new FakeOpenFiado());

    const output = await tool.handle();

    expect(output).toEqual({ customers: 2, openTotal: '200.00' });
  });
});
