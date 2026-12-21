import { FakeAliasRepository } from '../persistence/learning-fakes.fixture.js';
import { GetFiadoTotalsTool } from './get-fiado-totals.tool.js';
import { GetProductCostsTool } from './get-product-costs.tool.js';
import { FakeProductRecords } from './product-fakes.fixture.js';
import {
  callWith,
  COST_ROWS,
  FakeCostSheet,
  FakeOpenFiado,
} from './tool-fakes.fixture.js';

const MENU = COST_ROWS.map(({ id, name }) => ({
  id,
  name,
  category: 'Lanches',
  active: true,
}));
const [BACON, SALADA] = COST_ROWS;

function costsTool(rows = COST_ROWS, aliases?: FakeAliasRepository) {
  const catalog = new FakeProductRecords({ catalog: MENU, aliases });
  return new GetProductCostsTool(new FakeCostSheet(rows), catalog);
}

const namesOf = (output: { products: { name: string }[] }) =>
  output.products.map((row) => row.name);

describe('get_product_costs', () => {
  it('abaixo da meta, e a busca acha como o dono fala', async () => {
    const below = await costsTool().handle(
      callWith({ filtro: 'abaixo_da_meta', busca: null }),
    );
    const bacon = await costsTool().handle(
      callWith({ filtro: 'todos', busca: 'xis bacon' }),
    );

    expect(namesOf(below)).toEqual(['X Salada']);
    expect(namesOf(bacon)).toEqual(['X Bacon']);
  });

  it('acha pelo apelido ensinado', async () => {
    const aliases = new FakeAliasRepository(() => new Date());
    await aliases.save({
      kind: 'PRODUCT',
      alias: 'da casa',
      itemIds: [SALADA.id],
      createdBy: 1,
    });

    const output = await costsTool(COST_ROWS, aliases).handle(
      callWith({ filtro: 'todos', busca: 'da casa' }),
    );

    expect(namesOf(output)).toEqual(['X Salada']);
  });

  it('todos os lanches, sem corte, da pior margem para a melhor e sem margem no fim', async () => {
    const many = Array.from({ length: 50 }, (_, index) => ({
      ...BACON,
      id: 100 + index,
      name: `Lanche ${index}`,
      marginPercent: index === 0 ? null : `${90 - index}.0`,
    }));

    const output = await costsTool(many).handle(
      callWith({ filtro: 'todos', busca: null }),
    );

    expect(output.total).toBe(50);
    expect(namesOf(output)).toHaveLength(50);
    expect(namesOf(output)[0]).toBe('Lanche 49');
    expect(namesOf(output).at(-1)).toBe('Lanche 0');
  });

  it('nada achado: lista vazia com as sugestões', async () => {
    const output = await costsTool().handle(
      callWith({ filtro: 'todos', busca: 'bacon duplo' }),
    );

    expect(output).toMatchObject({ products: [], suggestions: ['X Bacon'] });
  });
});

describe('get_fiado_totals', () => {
  it('só quantidade de clientes e total em aberto', async () => {
    const tool = new GetFiadoTotalsTool(new FakeOpenFiado());

    const output = await tool.handle();

    expect(output).toEqual({ customers: 2, openTotal: '200.00' });
  });
});
