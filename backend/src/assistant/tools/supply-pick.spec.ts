import { ToolInputError } from '../contracts/tool-input-error.js';
import { PAES, SUPPLY_CATALOG } from './supply-fakes.fixture.js';
import {
  MAX_SUPPLIES_FOUND,
  notFound,
  pickSupplies,
  requirePick,
} from './supply-pick.js';
import { PAO } from './tool-fakes.fixture.js';

describe('pickSupplies', () => {
  it('"pão": os cinco pães, com unidade', () => {
    const picked = pickSupplies({ busca: 'pão' }, SUPPLY_CATALOG);

    const byNumber = (a: number, b: number) => a - b;
    expect(picked?.found.map((item) => item.id).sort(byNumber)).toEqual(
      [...PAES].sort(byNumber),
    );
    expect(picked?.found[0]).toHaveProperty('countUnit', 'un');
  });

  it('por id: só aquele; id que não existe é erro com o id', () => {
    expect(pickSupplies({ insumoId: PAO }, SUPPLY_CATALOG)?.found).toEqual([
      SUPPLY_CATALOG[0],
    ]);
    expect(() => pickSupplies({ insumoId: 99 }, SUPPLY_CATALOG)).toThrow(
      new ToolInputError(
        'Insumo 99 não existe: esperado um insumoId devolvido por uma ferramenta de insumo',
      ),
    );
  });

  it('sem busca nem id: null (a ferramenta lista tudo)', () => {
    expect(pickSupplies({}, SUPPLY_CATALOG)).toBeNull();
  });

  it('nada casa: sem achado, com as sugestões da análise de nomes', () => {
    expect(pickSupplies({ busca: 'nutella' }, SUPPLY_CATALOG)).toEqual({
      found: [],
      leftOut: [],
      suggestions: [],
    });
  });

  it('mais de 10 achados: responde por 10, os outros vão para "deixei de fora"', () => {
    const many = Array.from({ length: 12 }, (_, index) => ({
      ...SUPPLY_CATALOG[0],
      id: 100 + index,
      name: `Pão tipo ${index + 1}`,
    }));

    const picked = pickSupplies({ busca: 'pão' }, many);

    expect(MAX_SUPPLIES_FOUND).toBe(10);
    expect(picked?.found).toHaveLength(10);
    expect(picked?.leftOut).toHaveLength(2);
  });
});

describe('requirePick', () => {
  it('sem busca nem id: erro com o que veio', () => {
    expect(() => requirePick({}, SUPPLY_CATALOG)).toThrow(
      'Entrada {} sem busca nem insumoId: esperado { busca } ou { insumoId }',
    );
  });
});

describe('notFound', () => {
  it('leva a busca e as sugestões', () => {
    const picked = { found: [], leftOut: [], suggestions: [] };

    expect(notFound({ busca: 'nutella' }, picked)).toEqual({
      found: false,
      busca: 'nutella',
      suggestions: [],
    });
  });
});
