import { fakeToolkit } from '../toolkit/toolkit-fakes.fixture.js';
import { costsForModel } from './get-product-costs.tool.js';
import { costsCard } from './report-cards.js';
import { COST_ROWS, OWNER_CONTEXT } from './tool-fakes.fixture.js';

async function cardOf(tool: string, input: Record<string, unknown>) {
  const outcome = await fakeToolkit().run(tool, input, OWNER_CONTEXT);
  if (!outcome.ok) throw new Error(`${tool}: ${outcome.error}`);
  return outcome.card;
}

describe('cartões da Análise e dos Custos', () => {
  it.each([
    ['get_sales_summary', {}, 'sales_summary'],
    ['get_sales_by_weekday', {}, 'weekday_sales'],
    ['get_sales_breakdown', { por: 'bairro' }, 'neighborhood_sales'],
    ['get_sales_breakdown', { por: 'dia' }, 'daily_sales'],
    ['get_top_products', {}, 'product_ranking'],
    ['get_top_products', { por: 'categoria' }, 'category_sales'],
    ['get_expenses_summary', {}, 'expenses'],
  ])('%s %j → %s, com o período e os botões', async (tool, input, kind) => {
    const card = await cardOf(tool, input);

    expect(card?.body).toMatchObject({
      kind,
      period: { label: 'últimas 4 semanas' },
    });
    expect(card?.options.map((option) => option.id)).toContain(
      'ultimas_4_semanas',
    );
    expect(card?.options.at(-1)?.kind).toBe('custom_period');
  });

  it('get_product_costs: sem período; nada achado, sem cartão', async () => {
    const found = await cardOf('get_product_costs', {
      filtro: 'abaixo_da_meta',
      busca: null,
    });
    const missing = await cardOf('get_product_costs', {
      filtro: 'todos',
      busca: 'nutella',
    });

    expect(found).toMatchObject({
      body: { kind: 'product_costs', onlyBelowTarget: true },
      options: [],
    });
    expect(missing).toBeNull();
  });

  it('50 lanches: o modelo lê as 40 piores margens, o cartão mostra os 50', () => {
    const products = Array.from({ length: 50 }, (_, id) => ({
      ...COST_ROWS[0],
      id,
    }));
    const output = {
      products,
      total: 50,
      truncated: false,
      similarCount: 0,
      suggestions: [],
    };

    const seen = costsForModel(output);
    const card = costsCard(output, { filtro: 'todos', busca: null });

    expect(seen).toMatchObject({ total: 50, truncated: true });
    expect(seen.products).toHaveLength(40);
    expect(card?.body.kind === 'product_costs' && card.body.rows).toHaveLength(
      50,
    );
  });
});
