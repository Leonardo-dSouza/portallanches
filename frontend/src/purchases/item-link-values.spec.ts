import {
  farFromBase,
  linkedByOtherUnit,
  initialChoice,
  linkChoices,
  linkPreview,
  suggestedProductName,
} from './item-link-values';

describe('linkPreview', () => {
  it('divide o preço da nota pela embalagem e compara com a base (a conta do backend)', () => {
    expect(linkPreview('45.79', '36', '1.2444')).toEqual({
      paidPerUnit: '1.2719',
      basePerUnit: '1.2444',
      diffPercent: '2.2',
      above: true,
    });
  });

  it('abaixo da base dá diferença negativa', () => {
    expect(linkPreview('42.90', '36', '1.2444')).toMatchObject({
      paidPerUnit: '1.1917',
      diffPercent: '-4.2',
      above: false,
    });
  });

  it('sem preço base, mostra só o pago', () => {
    expect(linkPreview('3.99', '1', null)).toEqual({
      paidPerUnit: '3.9900',
      basePerUnit: null,
      diffPercent: null,
      above: false,
    });
  });

  it('embalagem sem quantidade não tem conta', () => {
    expect(linkPreview('3.99', '0', '1')).toBeNull();
  });
});

describe('farFromBase', () => {
  // 2026-12-05: a maionese bag 1,6 kg ligada como 1 kg pagava 21,90/kg contra a base 14,90 da
  // planilha (+47%); o ovo de verdade varia de -32,5% a +26% e não pode avisar.
  it.each([
    ['21.90', '1', '14.90', true],
    ['3.09', '12', '3.09', true],
    ['9.90', '20', '0.7333', false],
    ['18.49', '20', '0.7333', false],
    ['20.80', '1', '14.90', false],
    ['9.00', '1', '14.90', false],
    ['8.90', '1', '14.90', true],
  ])(
    'pago %s ÷ %s contra base %s: longe = %s',
    (price, quantity, base, far) => {
      const preview = linkPreview(price, quantity, base);
      expect(preview && farFromBase(preview)).toBe(far);
    },
  );

  it('sem base não avisa', () => {
    const preview = linkPreview('3.99', '1', null);
    expect(preview && farFromBase(preview)).toBe(false);
  });
});

describe('linkedByOtherUnit', () => {
  // Amstel da Spani (2026-12-05): o código vem como 1 FD e como 12 UN; a ligação é do fardo.
  it.each([
    ['FD', 'UN', 'FD'],
    ['FD', 'fd ', null],
    [null, 'UN', null],
    [undefined, 'UN', null],
  ] as const)('ligação %s, linha %s → %s', (linkUnit, lineUnit, expected) => {
    expect(linkedByOtherUnit({ unit: linkUnit }, lineUnit)).toBe(expected);
  });

  it('sem ligação não há outra unidade', () => {
    expect(linkedByOtherUnit(null, 'UN')).toBeNull();
  });
});

const BURGER = {
  id: 10,
  countUnit: 'un',
  packages: [{ name: 'caixa', quantity: '36' }],
};

describe('linkChoices', () => {
  it('as embalagens do insumo e a unidade', () => {
    expect(linkChoices(BURGER, null)).toEqual([
      { label: 'caixa', quantity: '36' },
      { label: null, quantity: '1' },
    ]);
  });

  it('mantém a embalagem gravada que o insumo não tem mais', () => {
    expect(linkChoices(BURGER, { label: 'fardo', quantity: '56' })).toEqual([
      { label: 'caixa', quantity: '36' },
      { label: null, quantity: '1' },
      { label: 'fardo', quantity: '56' },
    ]);
  });

  it('não repete a gravada quando ela já está na lista', () => {
    expect(
      linkChoices(BURGER, { label: 'caixa', quantity: '36.000' }),
    ).toHaveLength(2);
  });
});

describe('initialChoice', () => {
  const link = {
    supplyId: 10,
    supplyName: 'Hambúrguer',
    baseQuantity: '56',
    label: 'fardo',
    productName: null,
    deductOnSale: true,
  };

  it('a da ligação gravada, no mesmo insumo', () => {
    expect(initialChoice(link, BURGER, 'HAMB FAROESTE 36X56G')).toEqual({
      label: 'fardo',
      quantity: '56',
    });
  });

  it('a primeira do insumo, quando troca de insumo e a descrição não diz o tamanho', () => {
    expect(initialChoice(link, { ...BURGER, id: 11 }, 'HAMBURGUER')).toEqual({
      label: 'caixa',
      quantity: '36',
    });
  });

  // 2026-12-05: sem ligação gravada, o tamanho vem da descrição da nota.
  it('sem ligação, o tamanho da descrição na unidade do insumo', () => {
    const mayo = { id: 36, countUnit: 'kg', packages: [] };
    expect(initialChoice(null, mayo, 'HELLMANNS BAG 1,6kg')).toEqual({
      label: null,
      quantity: '1.6',
    });
  });

  it('o tamanho da descrição que bate com uma embalagem usa o nome dela', () => {
    const egg = {
      id: 31,
      countUnit: 'un',
      packages: [
        { name: 'bandeja', quantity: '30' },
        { name: 'bandeja de 20', quantity: '20' },
      ],
    };
    expect(initialChoice(null, egg, 'OVOS IANA EXTRA CLASSE A C20')).toEqual({
      label: 'bandeja de 20',
      quantity: '20',
    });
  });
});

describe('suggestedProductName', () => {
  const known = [
    { supplyId: 5, productName: 'Bacon Seara kg' },
    { supplyId: 9, productName: 'Queijo Seara kg' },
  ];

  it('o produto que o insumo já tem, quando o nome bate', () => {
    expect(
      suggestedProductName('BACON SEARA PEDACO DEF ATC kg', 5, known),
    ).toBe('Bacon Seara kg');
  });

  it('sem produto que bata: a descrição da nota com a 1ª letra maiúscula', () => {
    expect(suggestedProductName('BACON SEARA PEDACO DEF ATC kg', 5, [])).toBe(
      'Bacon Seara Pedaco Def Atc Kg',
    );
    expect(suggestedProductName('HAMBURGUER BOV 56G CX36', 10, [])).toBe(
      'Hamburguer Bov 56g Cx36',
    );
  });

  it('outra marca do mesmo insumo não vem sugerida (só "bacon" batia e juntava as marcas)', () => {
    expect(suggestedProductName('BACON PERDIGAO FATIADO kg', 5, known)).toBe(
      'Bacon Perdigao Fatiado Kg',
    );
  });

  it('descrição longa: a sugestão cabe nos 60 caracteres do produto', () => {
    const name = suggestedProductName(
      'QUEIJO MUSSARELA FATIADO TIROLEZ PECA RESFRIADA APROX 3KG CONGELADO',
      9,
      [],
    );
    expect(name).toBe(
      'Queijo Mussarela Fatiado Tirolez Peca Resfriada Aprox 3kg',
    );
    expect(name.length).toBeLessThanOrEqual(60);
  });

  it('produto de outro insumo não vale', () => {
    const withCheese = [
      ...known,
      { supplyId: 9, productName: 'Queijo Prato kg' },
    ];
    expect(suggestedProductName('QUEIJO PRATO KG', 5, withCheese)).toBe(
      'Queijo Prato Kg',
    );
  });
});
