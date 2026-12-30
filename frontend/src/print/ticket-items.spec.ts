import { treeOfOrderItems } from '../cash/item-tree';
import { storedItem, storedLine, X_SALADA } from '../test-support/order-menu';
import { DEFAULT_TICKET_SETTINGS } from './ticket-settings';
import { ticketItemsOf } from './ticket-items';

const ACAI_RULES = {
  artisanalMark: 'Art',
  ticketAbbreviations: [
    { from: 'Leite condensado', to: 'LC' },
    { from: 'Leite em pó', to: 'LP' },
  ],
};

describe('ticketItemsOf', () => {
  it('lanche com o valor dele na linha do nome e o adicional com o total de todos (80 mm, 2026-12-17)', () => {
    // O exemplo do usuário (2026-10-11): 3 lanches, +1 cheddar e +2 ovo em cada um. Até
    // 2026-12-17 o adicional saía pelo preço de 1 lanche e o lanche completo numa linha embaixo;
    // agora as linhas somam o item, como no pop-up do pedido: 41,70 + 9,00 + 15,00 = 65,70.
    // A quantidade é a de cada lanche; de 2026-12-23 a 2026-12-29 foi a de todos ("+6 ovo").
    const [item] = ticketItemsOf(
      treeOfOrderItems([
        storedItem(
          storedLine('X Bacon Salada', 'Tradicional', 3, '13.90', 14),
          [
            storedLine('Add cheddar', 'Adicionais', 3, '3.00'),
            storedLine('Add ovo', 'Adicionais', 6, '2.50'),
          ],
          'sem salada',
        ),
      ]),
      DEFAULT_TICKET_SETTINGS,
      [],
    );
    expect(item).toEqual({
      key: expect.any(String),
      layout: 'lanche',
      quantity: 3,
      title: '3 X Bacon Salada',
      choice: null,
      addons: [
        {
          key: expect.any(String),
          label: '+1 cheddar',
          quantity: 3,
          unitPrice: '3.00',
          total: '9.00',
        },
        {
          key: expect.any(String),
          label: '+2 ovo',
          quantity: 6,
          unitPrice: '2.50',
          total: '15.00',
        },
      ],
      removals: [],
      note: 'sem salada',
      bundle: { main: [], rest: [] },
      unitPrice: '13.90',
      total: '41.70',
    });
  });

  it('lanche sem adicional: com a marca e as abreviações', () => {
    const [item] = ticketItemsOf(
      treeOfOrderItems([
        storedItem(storedLine('X Salada', 'Artesanal', 2, '25.90', 9)),
      ]),
      { artisanalMark: '(art)', ticketAbbreviations: [{ from: 'X', to: '' }] },
      [],
    );
    expect(item).toMatchObject({
      layout: 'lanche',
      title: '2 Salada (art)',
      addons: [],
      unitPrice: '25.90',
      total: '51.80',
    });
  });

  it('o resto numa linha, como antes: adicional com o total de todos os itens', () => {
    const [acai] = ticketItemsOf(
      treeOfOrderItems([
        storedItem(storedLine('Açaí 300ml', 'Açaí', 2, '8.50'), [
          storedLine('Leite condensado', 'Adicionais do açaí', 2, '3.50'),
          storedLine('Leite em pó', 'Adicionais do açaí', 4, '3.50'),
        ]),
      ]),
      ACAI_RULES,
      [],
    );
    expect(acai).toMatchObject({
      layout: 'inline',
      title: '2 Açaí 300ml',
      addons: [
        { label: '+1 LC', unitPrice: '3.50', total: '7.00' },
        { label: '+2 LP', unitPrice: '3.50', total: '14.00' },
      ],
      unitPrice: '8.50',
      total: '17.00',
    });
  });

  it('açaí sem adicional continua "Puro"; bebida sai com o nome abreviado', () => {
    const items = ticketItemsOf(
      treeOfOrderItems([
        storedItem(storedLine('Açaí 300ml', 'Açaí', 1, '8.50')),
        storedItem(storedLine('Coca Cola 600ml', 'Refrigerantes', 1, '7.00')),
      ]),
      {
        artisanalMark: 'Art',
        ticketAbbreviations: [{ from: 'Coca Cola', to: 'Coca' }],
      },
      [],
    );
    expect(items.map((item) => item.title)).toEqual([
      '1 Açaí 300ml Puro',
      '1 Coca 600ml',
    ]);
  });
});

describe('ticketItemsOf: retirada', () => {
  it('sai com as abreviações da comanda, sem mudar o preço do lanche', () => {
    const lanche = storedItem(
      storedLine('X Egg', 'Tradicional', 1, '19.00', 11),
    );
    const [item] = ticketItemsOf(
      treeOfOrderItems([
        {
          ...lanche,
          removals: [{ supplyId: 1, supplyName: 'Hambúrguer 56g' }],
        },
      ]),
      {
        artisanalMark: 'Art',
        ticketAbbreviations: [{ from: 'Hambúrguer 56g', to: 'hamb' }],
      },
      [],
    );
    expect(item.removals).toEqual(['s/ hamb']);
    expect(item.unitPrice).toBe('19.00');
  });
});

describe('ticketItemsOf: pão (2026-11-08)', () => {
  it('sai abreviado embaixo do nome, sem preço, e o preço dele soma no lanche', () => {
    const [item] = ticketItemsOf(
      treeOfOrderItems([
        {
          ...storedItem(storedLine('X Salada', 'Artesanal', 2, '33.80', 9)),
          choice: storedLine('Pão Brioche', 'Pão', 2, '1.00'),
        },
      ]),
      {
        ...DEFAULT_TICKET_SETTINGS,
        ticketAbbreviations: [{ from: 'Pão Brioche', to: 'Brioche' }],
      },
      [],
    );
    expect(item.choice).toBe('Brioche');
    expect([item.unitPrice, item.total]).toEqual(['34.80', '69.60']);
  });

  it('combo aberto: itens embaixo sem valor, adicional com "+" depois do lanche, abreviados', () => {
    const combo = {
      ...X_SALADA,
      id: 1,
      name: 'Combo X Salada',
      menuNumber: null,
      categoryName: 'Combos',
      addonCategoryId: null,
      bundleItems: [
        { name: 'X Salada', quantity: 1, addon: false },
        { name: 'Guaraná Antarctica Lata 350ml', quantity: 1, addon: false },
        { name: 'Add Cheddar Fatia', quantity: 1, addon: true },
      ],
    };
    const rules = {
      artisanalMark: 'Art',
      ticketAbbreviations: [
        { from: 'Guaraná Antarctica Lata 350ml', to: 'Guaraná Lt' },
        { from: 'Cheddar Fatia', to: 'Ched Fatia' },
      ],
    };
    const [item] = ticketItemsOf(
      treeOfOrderItems([
        storedItem(storedLine('Combo X Salada', 'Combos', 2, '22.90')),
      ]),
      rules,
      [combo],
    );
    expect(item).toMatchObject({
      layout: 'lanche',
      title: '2 Combo X Salada',
      bundle: { main: ['2 X Salada', '+2 Ched Fatia'], rest: ['2 Guaraná Lt'] },
      unitPrice: '22.90',
      total: '45.80',
    });
  });

  it('item que não é combo (ou combo fora do cardápio do dia) não abre nada', () => {
    const [coca] = ticketItemsOf(
      treeOfOrderItems([storedItem(storedLine('Coca', 'Refrigerantes', 1))]),
      DEFAULT_TICKET_SETTINGS,
      [],
    );
    expect(coca).toMatchObject({
      layout: 'inline',
      bundle: { main: [], rest: [] },
    });
  });
});

describe('ticketItemsOf: quantidade total do combo (2026-12-23)', () => {
  const combo2 = {
    ...X_SALADA,
    id: 1,
    name: 'Combo 2',
    menuNumber: null,
    bundleItems: [
      { name: 'X Salada', quantity: 2, addon: false },
      { name: 'Guaraná 600', quantity: 1, addon: false },
    ],
  };

  it.each([
    { combos: 1, main: '2 X Salada', rest: '1 Guaraná 600', egg: '+2 ovo' },
    { combos: 5, main: '10 X Salada', rest: '5 Guaraná 600', egg: '+10 ovo' },
  ])(
    '$combos Combo 2 com 2 ovos cada: $main, $rest e $egg, sem mudar os valores',
    ({ combos, main, rest, egg }) => {
      const [item] = ticketItemsOf(
        treeOfOrderItems([
          storedItem(storedLine('Combo 2', 'Combos', combos, '40.00'), [
            storedLine('Add ovo', 'Adicionais', 2 * combos, '2.50'),
          ]),
        ]),
        DEFAULT_TICKET_SETTINGS,
        [combo2],
      );
      expect(item.bundle).toEqual({ main: [main], rest: [rest] });
      expect(item.addons).toMatchObject([
        { label: egg, unitPrice: '2.50', total: `${5 * combos}.00` },
      ]);
      expect([item.unitPrice, item.total]).toEqual([
        '40.00',
        `${40 * combos}.00`,
      ]);
    },
  );
});
