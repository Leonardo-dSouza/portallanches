import { catalogItem, SEARCH_CATALOG } from './item-search.fixture.js';
import { normalizeSearch, searchItems } from './item-search.js';

const names = (items: { name: string }[]): string[] =>
  items.map((item) => item.name);

const COCAS = [
  'Coca-Cola Lata',
  'Coca-Cola Zero Lata',
  'Coca-Cola 600ml',
  'Coca-Cola 1L',
  'Coca-Cola 2L',
  'Coca-Cola 200ml',
];

const PAES = [
  'Pão de Hambúrguer',
  'Pão Brioche',
  'Pão de Hot Dog',
  'Pão Francês',
  'Pão Australiano',
];

describe('normalizeSearch', () => {
  it.each([
    ['Pães', 'pao'],
    ['COCAS', 'coca'],
    ['xsalada', 'x salada'],
    ['X-Salada', 'x salada'],
    ['xis salada', 'x salada'],
    ['Porções', 'porcao'],
    ['refri', 'refrigerante'],
    ['Cachorros-quentes', 'hot dog'],
    ['dogão', 'hot dog'],
    ['pão de hambúrgueres', 'pao hamburguer'],
    ['Água com gás', 'agua gas'],
    ['xarope', 'xarope'],
  ])('%s → %s', (query, expected) => {
    expect(normalizeSearch(query)).toBe(expected);
  });
});

describe('searchItems', () => {
  it.each(['coca', 'cocas'])(
    '%s: as 6 Cocas, Doce Cocada deixada de fora',
    (query) => {
      const result = searchItems(query, SEARCH_CATALOG);
      expect(result.tier).toBe('words');
      expect(names(result.matches).sort()).toEqual([...COCAS].sort());
      expect(names(result.leftOut)).toEqual(['Doce Cocada']);
    },
  );

  it.each(['pães', 'pão', 'paes'])('%s: os 5 pães', (query) => {
    const result = searchItems(query, SEARCH_CATALOG);
    expect(names(result.matches).sort()).toEqual([...PAES].sort());
  });

  it.each(['x salada', 'x-salada', 'xsalada', 'X SALADA'])(
    '%s: os dois X Salada exatos, combos só contados',
    (query) => {
      const result = searchItems(query, SEARCH_CATALOG);
      expect(result.tier).toBe('exact');
      expect(result.matches.map((item) => item.category).sort()).toEqual([
        'Artesanal',
        'Tradicional',
      ]);
      expect(result.similarCount).toBe(3);
    },
  );

  it.each(['refri', 'refrigerante', 'refrigerantes'])(
    '%s: a categoria Refrigerantes inteira, com a água',
    (query) => {
      const result = searchItems(query, SEARCH_CATALOG);
      expect(result.tier).toBe('category');
      expect(result.matches).toHaveLength(8);
      expect(names(result.matches)).toContain('Água com Gás');
    },
  );

  it.each([
    ['cerveja', ['Heineken Long Neck', 'Pilsen Lata']],
    ['porção', ['Batata Frita', 'Porção de Calabresa']],
  ])('%s: categoria pelo nome', (query, expected) => {
    const result = searchItems(query, SEARCH_CATALOG);
    expect(result.tier).toBe('category');
    expect(names(result.matches).sort()).toEqual(expected);
  });

  it('ovo: Add Ovo, Ovomaltine deixada de fora', () => {
    const result = searchItems('ovo', SEARCH_CATALOG);
    expect(names(result.matches)).toEqual(['Add Ovo']);
    expect(names(result.leftOut)).toEqual(['Ovomaltine']);
  });

  it('hamb: sem palavra inteira, cai no começo de palavra', () => {
    const result = searchItems('hamb', SEARCH_CATALOG);
    expect(result.tier).toBe('prefix');
    expect(names(result.matches)).toEqual(['Pão de Hambúrguer']);
    expect(result.leftOut).toEqual([]);
  });

  it.each(['cachorro quente', 'dogão'])(
    '%s: Hot Dog pelo sinônimo',
    (query) => {
      const result = searchItems(query, SEARCH_CATALOG);
      expect(names(result.matches)).toEqual(['Hot Dog']);
    },
  );

  it('acai 500: número casa o começo da palavra (500ml)', () => {
    const result = searchItems('acai 500', SEARCH_CATALOG);
    expect(names(result.matches)).toEqual(['Açaí 500ml']);
  });

  it('coca 2: número não casa outro número (200ml)', () => {
    const result = searchItems('coca 2', SEARCH_CATALOG);
    expect(names(result.matches)).toEqual(['Coca-Cola 2L']);
  });

  it('leite ninho: nada; sugere os leites (máx. 3)', () => {
    const result = searchItems('leite ninho', SEARCH_CATALOG);
    expect(result.tier).toBe('none');
    expect(result.matches).toEqual([]);
    expect(names(result.suggestions)).toEqual([
      'Leite Condensado',
      'Leite em Pó',
    ]);
  });

  it('sugestões param em 3', () => {
    const result = searchItems('pão ninho', SEARCH_CATALOG);
    expect(result.tier).toBe('none');
    expect(result.suggestions).toHaveLength(3);
  });

  it('nutella: nada e sem sugestão', () => {
    const result = searchItems('nutella', SEARCH_CATALOG);
    expect(result).toEqual({
      tier: 'none',
      matches: [],
      similarCount: 0,
      leftOut: [],
      suggestions: [],
    });
  });

  it('busca só com palavras vazias não casa tudo', () => {
    expect(searchItems('de', SEARCH_CATALOG).matches).toEqual([]);
  });

  it('apelido vale como exato (camada 0)', () => {
    const milk = catalogItem('Leite em Pó');
    const result = searchItems('Leite Ninho', SEARCH_CATALOG, [
      { alias: 'leite ninho', itemIds: [milk.id] },
    ]);
    expect(result.tier).toBe('alias');
    expect(result.matches).toEqual([milk]);
  });

  it('apelido sem item válido é ignorado', () => {
    const result = searchItems('leite ninho', SEARCH_CATALOG, [
      { alias: 'leite ninho', itemIds: [999] },
    ]);
    expect(result.tier).toBe('none');
  });

  it('apelido não traz item desativado', () => {
    const inactive = catalogItem('Coca-Cola 200ml');
    const lata = catalogItem('Coca-Cola Lata');
    const result = searchItems('minha coca', SEARCH_CATALOG, [
      { alias: 'minha coca', itemIds: [inactive.id, lata.id] },
    ]);
    expect(result.matches).toEqual([lata]);
  });

  it('ordena por menos palavras a mais, depois nome', () => {
    const result = searchItems('salada', SEARCH_CATALOG);
    expect(names(result.matches)).toEqual([
      'X Salada',
      'X Salada',
      'Combo 01 X Salada',
      'Combo 03 X Salada',
      'Combo 02 X Salada Duplo',
    ]);
  });

  it('desativado continua na lista, marcado', () => {
    const result = searchItems('coca', SEARCH_CATALOG);
    const inactive = result.matches.find((item) => item.id === 6);
    expect(inactive).toMatchObject({ name: 'Coca-Cola 200ml', active: false });
  });
});
