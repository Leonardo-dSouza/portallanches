import { ToolInputError } from '../contracts/tool-input-error.js';
import { catalogItem } from '../domain/item-search.fixture.js';
import {
  GetProductSalesTool,
  productSalesCard,
  type ProductSalesInput,
} from './get-product-sales.tool.js';
import {
  FakeCategorySales,
  FakeProductRecords,
  storeSale,
} from './product-fakes.fixture.js';
import { callWith, PII, TODAY } from './tool-fakes.fixture.js';
import { FakeAliasRepository } from '../persistence/learning-fakes.fixture.js';

const item = catalogItem;
const COCA_SALES = [
  storeSale(item('Coca-Cola Lata'), 20, '140.00'),
  storeSale(item('Coca-Cola Zero Lata'), 6, '42.00'),
  storeSale(item('Coca-Cola 600ml'), 9, '81.00'),
  storeSale(item('Coca-Cola 2L'), 4, '56.00'),
  storeSale(item('Coca-Cola 200ml'), 3, '12.00'),
  storeSale(item('Doce Cocada'), 7, '35.00'),
];

function setup(records = new FakeProductRecords()) {
  const analytics = new FakeCategorySales(COCA_SALES);
  const tool = new GetProductSalesTool(analytics, records, () => TODAY);
  const run = (input: ProductSalesInput) => tool.handle(callWith(input));
  return { analytics, records, run };
}

describe('GetProductSalesTool', () => {
  it('"coca" nas últimas 4 semanas: 6 linhas (a de 0 venda também), total e Doce Cocada de fora', async () => {
    const { analytics, records, run } = setup();

    const output = await run({ busca: 'coca' });

    if (!output.found) throw new Error('esperado found: true');
    expect(output.period).toEqual({
      from: '2026-11-19',
      to: TODAY,
      label: 'últimas 4 semanas',
      clamped: false,
    });
    expect(output.rows.map((row) => [row.name, row.quantity])).toEqual([
      ['Coca-Cola Lata', 20],
      ['Coca-Cola 600ml', 9],
      ['Coca-Cola Zero Lata', 6],
      ['Coca-Cola 2L', 4],
      ['Coca-Cola 200ml', 3],
      ['Coca-Cola 1L', 0],
    ]);
    expect(output.total).toEqual({ quantity: 42, revenue: '331.00' });
    expect(output.leftOut.map((row) => row.name)).toEqual(['Doce Cocada']);
    expect(records.lineRanges).toEqual(analytics.ranges);
    expect(records.firstSaleReads).toBe(0);
  });

  it('iFood e combos vêm das linhas do período', async () => {
    const xSalada = item('X Salada');
    const records = new FakeProductRecords({
      lines: [
        { productId: 14, quantity: 2, unitPrice: '80.00', channel: 'STORE' },
        {
          productId: xSalada.id,
          quantity: 1,
          unitPrice: '30.00',
          channel: 'IFOOD',
        },
      ],
      bundles: [
        {
          id: 14,
          name: 'Combo 03 X Salada',
          items: [{ productId: xSalada.id, quantity: 3 }],
        },
      ],
    });
    const { run } = setup(records);

    const output = await run({ produtoIds: [xSalada.id] });

    expect(output).toMatchObject({
      found: true,
      ifood: { quantity: 1, revenue: '30.00' },
      inCombos: [{ productId: xSalada.id, quantity: 6 }],
    });
    expect(records.lineIds).toEqual([[xSalada.id, 14]]);
  });

  it('"nutella": não achou, sem sugestão e sem cartão', async () => {
    const { run } = setup();

    const output = await run({ busca: 'nutella' });

    expect(output).toMatchObject({
      found: false,
      busca: 'nutella',
      suggestions: [],
    });
    expect(productSalesCard(output, { busca: 'nutella' }, TODAY)).toBeNull();
  });

  it('"leite ninho": não achou; o cartão oferece as sugestões como botões', async () => {
    const { run } = setup();
    const input = { busca: 'leite ninho' };

    const output = await run(input);
    const card = productSalesCard(output, input, TODAY);

    expect(output.found).toBe(false);
    expect(card?.body).toMatchObject({
      kind: 'product_sales',
      rows: [],
      query: 'leite ninho',
    });
    expect(card?.options.map((option) => [option.label, option.kind])).toEqual([
      ['Leite Condensado', 'include'],
      ['Leite em Pó', 'include'],
    ]);
  });

  it('apelido ensinado ("leite ninho" = Leite em Pó) vale como o nome exato', async () => {
    const aliases = new FakeAliasRepository(() => new Date());
    await aliases.save({
      kind: 'PRODUCT',
      alias: 'leite ninho',
      itemIds: [24],
      createdBy: 1,
    });
    await aliases.save({
      kind: 'SUPPLY',
      alias: 'coca',
      itemIds: [30],
      createdBy: 1,
    });
    const { run } = setup(new FakeProductRecords({ aliases }));

    const ninho = await run({ busca: 'Leite Ninho' });
    const coca = await run({ busca: 'coca' });

    expect(ninho).toMatchObject({
      found: true,
      rows: [{ id: 24, name: 'Leite em Pó' }],
      similarCount: 0,
      leftOut: [],
    });
    // Apelido de insumo não vale para produto.
    expect(coca.found && coca.rows.length).toBe(6);
  });

  it('busca e ids juntos (veio de um clique): usa os ids e oferece lembrar o apelido', async () => {
    const { run } = setup();
    const input = {
      busca: 'leite ninho',
      produtoIds: [item('Leite em Pó').id],
    };

    const output = await run(input);
    const card = productSalesCard(output, input, TODAY);

    expect(output.found && output.rows.map((row) => row.name)).toEqual([
      'Leite em Pó',
    ]);
    expect(card?.options.at(-1)).toMatchObject({
      kind: 'remember_alias',
      label: 'Lembrar que leite ninho é Leite em Pó',
      itemIds: [item('Leite em Pó').id],
    });
  });

  it('cartão: períodos, "Incluir Doce Cocada" e a busca do dono', async () => {
    const { run } = setup();
    const input = { busca: 'coca' };

    const card = productSalesCard(await run(input), input, TODAY);

    expect(card?.body).toMatchObject({ kind: 'product_sales', query: 'coca' });
    expect(card?.options.map((option) => option.id)).toEqual([
      'esta_semana',
      'ultimas_4_semanas',
      'mes-2026-12',
      'mes-2026-11',
      'custom',
      'include',
    ]);
    expect(card?.options.at(-1)).toMatchObject({
      label: 'Incluir Doce Cocada',
    });
  });

  it('id que não existe: erro com o id e o que se espera', async () => {
    const { run } = setup();

    await expect(run({ produtoIds: [999] })).rejects.toThrow(ToolInputError);
    await expect(run({ produtoIds: [999] })).rejects.toThrow(/999/);
  });

  it('"desde o início" parte da primeira venda; os outros períodos não a leem', async () => {
    const records = new FakeProductRecords({ firstSaleDate: '2026-09-12' });
    const { run } = setup(records);

    const output = await run({
      busca: 'coca',
      periodo: { preset: 'desde_o_inicio' },
    });

    expect(output.found && output.period.from).toBe('2026-09-12');
    expect(records.firstSaleReads).toBe(1);
  });

  it('saída não leva dado de cliente', async () => {
    const { run } = setup();

    const output = await run({ busca: 'coca' });

    const text = JSON.stringify(output);
    for (const secret of PII) expect(text).not.toContain(secret);
  });
});
