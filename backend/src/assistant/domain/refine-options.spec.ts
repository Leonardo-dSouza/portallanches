import { COCA_2L, COCA_LATA, DOCE_COCADA } from './answer-cards.fixture.js';
import {
  includeOption,
  monthlyOptions,
  periodOptions,
  rememberAliasOption,
  suggestionOptions,
} from './refine-options.js';

describe('periodOptions', () => {
  it('cinco botões; o último abre outro período', () => {
    expect(periodOptions('2026-12-20')).toEqual([
      {
        id: 'esta_semana',
        kind: 'period',
        label: 'Esta semana',
        period: { de: '2026-12-14', ate: '2026-12-20' },
        relative: true,
        createdOn: '2026-12-20',
      },
      {
        id: 'ultimas_4_semanas',
        kind: 'period',
        label: 'Últimas 4 semanas',
        period: { de: '2026-11-23', ate: '2026-12-20' },
        relative: true,
        createdOn: '2026-12-20',
      },
      {
        id: 'mes-2026-12',
        kind: 'period',
        label: 'Dezembro',
        period: { de: '2026-12-01', ate: '2026-12-20' },
        relative: true,
        createdOn: '2026-12-20',
      },
      {
        id: 'mes-2026-11',
        kind: 'period',
        label: 'Novembro',
        period: { de: '2026-11-01', ate: '2026-11-30' },
        relative: false,
        createdOn: '2026-12-20',
      },
      { id: 'custom', kind: 'custom_period', label: 'Outro período…' },
    ]);
  });

  it('em janeiro o mês anterior é dezembro do ano passado', () => {
    const options = periodOptions('2027-01-04');
    expect(options[3]).toMatchObject({
      id: 'mes-2026-12',
      label: 'Dezembro',
      period: { de: '2026-12-01', ate: '2026-12-31' },
    });
  });
});

describe('monthlyOptions', () => {
  it('3 meses, 6 meses e desde o início', () => {
    expect(monthlyOptions('2026-12-20', '2026-09-12')).toEqual([
      {
        id: 'ultimos_3_meses',
        kind: 'period',
        label: 'Últimos 3 meses',
        period: { de: '2026-10-01', ate: '2026-12-20' },
        relative: true,
        createdOn: '2026-12-20',
      },
      {
        id: 'ultimos_6_meses',
        kind: 'period',
        label: 'Últimos 6 meses',
        period: { de: '2026-07-01', ate: '2026-12-20' },
        relative: true,
        createdOn: '2026-12-20',
      },
      {
        id: 'desde_o_inicio',
        kind: 'period',
        label: 'Desde o início',
        period: { de: '2026-09-12', ate: '2026-12-20' },
        relative: true,
        createdOn: '2026-12-20',
      },
    ]);
  });

  it('sem venda nenhuma, sem "desde o início"', () => {
    expect(monthlyOptions('2026-12-20', null)).toHaveLength(2);
  });
});

describe('includeOption', () => {
  it('inclui o deixado de fora junto dos produtos de agora', () => {
    expect(includeOption([DOCE_COCADA], [COCA_2L.id, COCA_LATA.id])).toEqual({
      id: 'include',
      kind: 'include',
      label: 'Incluir Doce Cocada',
      productIds: [COCA_2L.id, COCA_LATA.id, DOCE_COCADA.id],
    });
  });

  it('vários deixados de fora num botão só', () => {
    const option = includeOption([DOCE_COCADA, COCA_LATA], [COCA_2L.id]);
    expect(option?.label).toBe('Incluir os 2 de fora');
  });

  it('nada de fora, sem botão', () => {
    expect(includeOption([], [COCA_2L.id])).toBeNull();
  });
});

describe('rememberAliasOption', () => {
  it('um item: o nome no rótulo e a busca normalizada', () => {
    const milk = {
      id: 24,
      name: 'Leite em Pó',
      category: 'Laticínios',
      active: true,
    };
    expect(rememberAliasOption('Leite Ninho', [milk], 'SUPPLY')).toEqual({
      id: 'remember',
      kind: 'remember_alias',
      label: 'Lembrar que leite ninho é Leite em Pó',
      alias: 'leite ninho',
      itemKind: 'SUPPLY',
      itemIds: [24],
    });
  });

  it('vários itens: a contagem no rótulo', () => {
    const option = rememberAliasOption(
      'cocas',
      [COCA_2L, COCA_LATA],
      'PRODUCT',
    );
    expect(option.label).toBe('Lembrar que coca são estes 2');
  });
});

describe('suggestionOptions', () => {
  it('insumo leva o tipo; produto fica como na Etapa 1.5, sem ele', () => {
    const [supply] = suggestionOptions([COCA_LATA], 'SUPPLY');
    const [product] = suggestionOptions([COCA_LATA]);

    expect(supply).toMatchObject({ kind: 'include', itemKind: 'SUPPLY' });
    expect(product).not.toHaveProperty('itemKind');
  });

  it('um botão por sugestão, cada um refaz a consulta só com aquele item', () => {
    expect(suggestionOptions([COCA_LATA, COCA_2L])).toEqual([
      {
        id: `suggest-${COCA_LATA.id}`,
        kind: 'include',
        label: COCA_LATA.name,
        productIds: [COCA_LATA.id],
      },
      {
        id: `suggest-${COCA_2L.id}`,
        kind: 'include',
        label: COCA_2L.name,
        productIds: [COCA_2L.id],
      },
    ]);
  });
});
