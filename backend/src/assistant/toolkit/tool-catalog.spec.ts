import { fakeToolkit } from './toolkit-fakes.fixture.js';

const definitions = () => fakeToolkit().definitions();
const descriptionOf = (name: string) =>
  definitions().find((tool) => tool.name === name)?.description ?? '';

describe('catálogo de ferramentas', () => {
  it('14 ferramentas, sem find_supply (a busca está dentro das de insumo)', () => {
    const names = definitions().map((tool) => tool.name);

    expect(names).toHaveLength(14);
    expect(names).not.toContain('find_supply');
  });

  it('ranking e vendas por produto com descrições que não se confundem', () => {
    expect(descriptionOf('get_top_products')).toContain('ranking');
    expect(descriptionOf('get_product_sales')).toContain('itens pedidos');
    expect(descriptionOf('get_top_products')).toContain('get_product_sales');
  });
});
