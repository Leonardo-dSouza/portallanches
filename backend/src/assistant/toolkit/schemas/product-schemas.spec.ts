import { GetProductSalesTool } from '../../tools/get-product-sales.tool.js';
import {
  FakeCategorySales,
  FakeProductRecords,
} from '../../tools/product-fakes.fixture.js';
import { callWith, TODAY } from '../../tools/tool-fakes.fixture.js';
import { productSalesInput, productSalesOutput } from './product-schemas.js';

describe('productSalesInput', () => {
  it('sem busca nem ids: erro que diz o que veio e o que se espera', () => {
    const parsed = productSalesInput.safeParse({});

    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues[0].message).toBe(
      'Entrada {} sem busca nem produtoIds: esperado { busca } ou { produtoIds }',
    );
  });

  it('aceita busca, ids ou os dois, com período opcional', () => {
    expect(productSalesInput.safeParse({ busca: 'coca' }).success).toBe(true);
    expect(productSalesInput.safeParse({ produtoIds: [1] }).success).toBe(true);
    const both = { busca: 'coca', produtoIds: [1], periodo: { mes: 11 } };
    expect(productSalesInput.safeParse(both).success).toBe(true);
  });
});

describe('productSalesOutput', () => {
  it('as duas formas da saída passam no schema estrito', async () => {
    const tool = new GetProductSalesTool(
      new FakeCategorySales([]),
      new FakeProductRecords(),
      () => TODAY,
    );

    for (const busca of ['coca', 'leite ninho']) {
      const output = await tool.handle(callWith({ busca }));
      expect(() => productSalesOutput.parse(output)).not.toThrow();
    }
  });
});
