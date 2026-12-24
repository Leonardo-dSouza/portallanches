import { render, screen, within } from '@testing-library/react';
import { storedItem, storedLine, X_SALADA } from '../test-support/order-menu';
import { orderFixture } from '../test-support/order-fixture';
import {
  addedReceipt,
  changedReceipt,
  fullReceipt,
  staffConsumptionReceipt,
} from './receipt-model';
import { DEFAULT_TICKET_SETTINGS } from './ticket-settings';
import { Ticket } from './Ticket';

const DINHEIRO = {
  id: 2,
  name: 'Dinheiro',
  active: true,
  sortOrder: 1,
  isCardTerminal: false,
  isCash: true,
  isFiado: false,
  isIfood: false,
};

const DAY = {
  paymentMethods: [DINHEIRO],
  zones: [],
  ticket: DEFAULT_TICKET_SETTINGS,
  menu: [],
};
const SALADA = storedItem(
  storedLine('X Salada', 'Tradicional', 2, '17.80', 9),
  [storedLine('Add bacon', 'Adicionais', 2, '6.00')],
  'sem tomate',
);

/** Entrega para o Colinas 1, bairro com o código ligado (2026-11-21). */
const COLINAS_DAY = {
  ...DAY,
  zones: [
    {
      id: 7,
      neighborhood: 'Colinas 1',
      neighborhoodKey: 'colinas 1',
      fee: '5.00',
      active: true,
      requiresDeliveryCode: true,
    },
  ],
};
const COLINAS_ORDER = {
  dayNumber: 4,
  type: 'DELIVERY' as const,
  customerId: 5,
  customerName: 'Ana',
  customerStreet: 'Rua A',
  customerNumber: '123',
  deliveryZoneId: 7,
};

describe('Ticket: código de entrega', () => {
  it('sai logo depois do bairro, só os 4 números e centralizado', () => {
    const order = orderFixture({ ...COLINAS_ORDER, deliveryCode: '4827' });
    render(<Ticket receipt={fullReceipt(order, COLINAS_DAY)} />);
    const code = screen.getByText('4827');
    expect(code).toHaveClass('ticket-code');
    expect(code.previousElementSibling).toHaveTextContent('Colinas 1');
  });

  it('o ALTERADO sai com o mesmo código', () => {
    const order = orderFixture({ ...COLINAS_ORDER, deliveryCode: '4827' });
    render(<Ticket receipt={changedReceipt(order, [], COLINAS_DAY)} />);
    expect(screen.getByText('4827')).toHaveClass('ticket-code');
  });

  it('entrega sem código não deixa espaço vazio', () => {
    const order = orderFixture({ ...COLINAS_ORDER, deliveryCode: null });
    const { container } = render(
      <Ticket receipt={fullReceipt(order, COLINAS_DAY)} />,
    );
    expect(container.querySelector('.ticket-code')).toBeNull();
  });
});

describe('Ticket', () => {
  it('entrega paga: "Pago" na mesma linha da forma, sem linha própria em caixa alta', () => {
    const order = orderFixture({
      dayNumber: 20,
      type: 'DELIVERY',
      prepaid: true,
      paymentMethodId: 2,
    });
    render(<Ticket receipt={fullReceipt(order, DAY)} />);
    expect(screen.getByText('Dinheiro · Pago')).toBeInTheDocument();
    expect(screen.queryByText('PAGO')).not.toBeInTheDocument();
  });

  it('a comanda: número, hora, tipo, nome, itens, total e pagamento', () => {
    render(
      <Ticket
        receipt={fullReceipt(
          orderFixture({
            dayNumber: 12,
            items: [SALADA],
            amount: '47.60',
            paymentMethodId: null,
            customerName: 'Maria',
          }),
          DAY,
        )}
      />,
    );
    const ticket = screen.getByRole('article', { name: 'Comanda #12' });
    expect(ticket).toHaveTextContent('#12');
    expect(ticket).toHaveTextContent('20:41');
    expect(ticket).toHaveTextContent('Balcão');
    expect(ticket).toHaveTextContent('Maria');
    expect(screen.getByText('+2 bacon')).toBeInTheDocument();
    expect(screen.getByText('sem tomate')).toBeInTheDocument();
    expect(screen.getByText('R$ 47,60')).toBeInTheDocument();
    expect(screen.getByText('A PAGAR: paga no fim')).toBeInTheDocument();
  });

  it('o tipo à esquerda, o número no meio e a hora à direita, numa linha só (80 mm, 2026-12-17)', () => {
    render(
      <Ticket
        receipt={fullReceipt(
          orderFixture({ dayNumber: 14, items: [SALADA] }),
          DAY,
        )}
      />,
    );
    const head = screen.getByText('#14').parentElement;
    expect(head?.tagName).toBe('HEADER');
    expect(head).toHaveTextContent(/^Balcão#1420:41$/);
  });

  it('a retirada sai embaixo do lanche, depois do adicional e antes da observação', () => {
    const noEgg = {
      ...SALADA,
      removals: [{ supplyId: 3, supplyName: 'Ovo' }],
    };
    render(
      <Ticket
        receipt={fullReceipt(
          orderFixture({ dayNumber: 13, items: [noEgg] }),
          DAY,
        )}
      />,
    );
    const lines = screen
      .getAllByRole('row')
      .map((row) => row.textContent ?? '');
    const removal = lines.indexOf('s/ Ovo');
    expect(lines[removal - 1]).toContain('+2 bacon');
    expect(lines[removal + 1]).toBe('sem tomate');
  });

  it('com 2 ou mais, o unitário e o total ao lado do nome; com 1, só o total; sem cabeçalho das colunas (80 mm, 2026-12-17)', () => {
    const coca = {
      ...storedItem(storedLine('Coca Cola 600ml', 'Refrigerantes', 1, '7.00')),
      productId: 60,
    };
    render(
      <Ticket
        receipt={fullReceipt(orderFixture({ items: [SALADA, coca] }), DAY)}
      />,
    );
    const rowTexts = screen.getAllByRole('row').map((row) =>
      within(row)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    );
    // Como no pop-up do pedido: 2 × 17,80 = 35,60 e 2 bacons a 6,00 = 12,00 (47,60 no item).
    // Com 1, só o total (o unitário é igual) (2026-12-17).
    expect(rowTexts).toEqual([
      ['2 X Salada', '17,80', '35,60'],
      ['+2 bacon', '6,00', '12,00'],
      ['sem tomate'],
      ['1 Coca Cola 600ml', '7,00'],
    ]);
    expect(screen.queryAllByRole('columnheader')).toEqual([]);
  });

  it('com 2 ou mais, o título de mais de 21 caracteres leva os valores para baixo (2026-12-17)', () => {
    const lanche = (name: string, price: string) =>
      storedItem(storedLine(name, 'Tradicional', 2, price, 9));
    const combo = storedItem(
      storedLine('Combo 03 X Salada + It Laranja', 'Combos', 2, '39.90'),
    );
    const items = [
      lanche('X Calafrango Salada', '26.00'),
      lanche('X Calafrango Bacon Salada', '29.30'),
      combo,
    ];
    render(<Ticket receipt={fullReceipt(orderFixture({ items }), DAY)} />);
    const rowTexts = screen.getAllByRole('row').map((row) =>
      within(row)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    );
    // Medido no cardápio da produção na POS-80: até 21 cabe ao lado; de 23 para cima quebrava.
    expect(rowTexts).toEqual([
      ['2 X Calafrango Salada', '26,00', '52,00'],
      ['2 X Calafrango Bacon Salada'],
      ['29,30', '', '58,60'],
      ['2 Combo 03 X Salada + It Laranja'],
      ['39,90', '', '79,80'],
    ]);
  });

  it('o NOVO do ALTERADO conta no limite do título, porque vai na mesma linha (2026-12-17)', () => {
    const calafrango = storedItem(
      storedLine('X Calafrango Salada', 'Tradicional', 2, '26.00', 9),
    );
    render(
      <Ticket
        receipt={changedReceipt(orderFixture({ items: [calafrango] }), [], DAY)}
      />,
    );
    const [title, values] = screen.getAllByRole('row').map((row) =>
      within(row)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    );
    expect(title).toEqual(['2 X Calafrango Salada NOVO']);
    expect(values).toEqual(['26,00', '', '52,00']);
  });

  it('bebida com 2 ou mais segue numa linha, com o unitário e o total (2026-12-17)', () => {
    const skol = storedItem(storedLine('Skol Lata', 'Cervejas', 2, '5.50'));
    render(
      <Ticket receipt={fullReceipt(orderFixture({ items: [skol] }), DAY)} />,
    );
    const cells = within(screen.getByRole('row'))
      .getAllByRole('cell')
      .map((cell) => cell.textContent);
    expect(cells).toEqual(['2 Skol Lata', '5,50', '11,00']);
  });

  it('lanche sem adicional: o valor na linha do nome e as retiradas numa linha só (80 mm, 2026-12-17)', () => {
    const hotDog = {
      ...storedItem(
        storedLine('Hot Dog', 'Tradicional', 1, '17.90', 9),
        [],
        'bem quente',
      ),
      removals: [
        { supplyId: 3, supplyName: 'Mostarda' },
        { supplyId: 4, supplyName: 'Maionese' },
      ],
    };
    render(
      <Ticket receipt={fullReceipt(orderFixture({ items: [hotDog] }), DAY)} />,
    );
    const rowTexts = screen.getAllByRole('row').map((row) =>
      within(row)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    );
    expect(rowTexts).toEqual([
      ['1 Hot Dog', '17,90'],
      ['s/ Mostarda, s/ Maionese'],
      ['bem quente'],
    ]);
  });

  it('combo aberto no papel: o nome com o valor, os itens sem valor embaixo (2026-11-21; valor no nome desde 2026-12-17)', () => {
    // O adicional pago é do lanche: sai antes da bebida, não embaixo dela (2026-12-10).
    const combo = {
      ...storedItem(storedLine('Combo X Salada', 'Combos', 1, '22.90'), [
        storedLine('Add Hambúrguer 56g', 'Adicionais', 1, '3.00'),
      ]),
      productId: 157,
    };
    const menu = [
      {
        ...X_SALADA,
        id: 157,
        name: 'Combo X Salada',
        menuNumber: null,
        bundleItems: [
          { name: 'X Salada', quantity: 1, addon: false },
          { name: 'Add Cheddar Fatia', quantity: 1, addon: true },
          { name: 'Guaraná Lata', quantity: 1, addon: false },
        ],
      },
    ];
    render(
      <Ticket
        receipt={fullReceipt(orderFixture({ items: [combo] }), {
          ...DAY,
          menu,
        })}
      />,
    );
    const rowTexts = screen.getAllByRole('row').map((row) =>
      within(row)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    );
    expect(rowTexts).toEqual([
      ['1 Combo X Salada', '22,90'],
      ['1 X Salada'],
      ['+1 Cheddar Fatia'],
      ['+1 Hambúrguer 56g', '3,00'],
      ['1 Guaraná Lata'],
    ]);
  });

  it('o nome do lanche sai em negrito; bebida e açaí não (2026-11-10, a térmica falhava no lanche)', () => {
    const coca = storedItem(
      storedLine('Coca Cola 600ml', 'Refrigerantes', 1, '7.00'),
    );
    render(
      <Ticket
        receipt={fullReceipt(orderFixture({ items: [SALADA, coca] }), DAY)}
      />,
    );
    const [lanche, bebida] = screen.getAllByRole('rowgroup');
    expect(lanche).toHaveClass('ticket-lanche');
    expect(bebida).not.toHaveClass('ticket-lanche');
  });

  it('a linha do adicional é marcada, para o CSS tirar o negrito no açaí (2026-12-17)', () => {
    const acai = storedItem(storedLine('Açaí 500ml', 'Açaí', 1, '12.50'), [
      storedLine('Mousse de Maracujá', 'Adicionais do açaí', 1, '5.00'),
    ]);
    render(
      <Ticket receipt={fullReceipt(orderFixture({ items: [acai] }), DAY)} />,
    );
    const addon = screen.getByText(/Mousse de Maracujá/).closest('tr');
    expect(addon).toHaveClass('ticket-item-addon');
    expect(addon?.closest('tbody')).not.toHaveClass('ticket-lanche');
  });

  it('o ALTERADO avisa no topo, marca o novo e lista o que saiu (2026-10-15)', () => {
    const coca = storedItem(
      storedLine('Coca Cola 600ml', 'Refrigerantes', 1, '7.00'),
    );
    render(
      <Ticket
        receipt={changedReceipt(
          orderFixture({ dayNumber: 7, items: [coca] }),
          [SALADA],
          DAY,
        )}
      />,
    );
    expect(screen.getByText('PEDIDO ALTERADO')).toBeInTheDocument();
    expect(screen.getByText('NOVO')).toBeInTheDocument();
    expect(screen.getByText(/^SAIU: 2 X Salada/)).toBeInTheDocument();
    expect(screen.getAllByRole('term').length).toBeGreaterThan(0);
  });

  it('consumo interno: a faixa CONSUMO INTERNO, para quem e os itens sem nenhum preço', () => {
    const receipt = staffConsumptionReceipt(
      {
        id: 40,
        closingId: 10,
        createdById: 2,
        createdAt: '2026-09-22T23:30:00.000Z',
        consumerName: 'Bianca',
        items: [SALADA],
        cmvTotal: '7.00',
        missingCostCount: 0,
      },
      DEFAULT_TICKET_SETTINGS,
      [],
    );
    render(<Ticket receipt={receipt} />);
    const ticket = screen.getByRole('article', {
      name: 'Comanda do consumo de Bianca',
    });
    expect(ticket).toHaveTextContent('CONSUMO INTERNO');
    expect(ticket).toHaveTextContent('Bianca');
    expect(within(ticket).getByText('+2 bacon')).toBeInTheDocument();
    expect(within(ticket).getByText('sem tomate')).toBeInTheDocument();
    expect(ticket).not.toHaveTextContent(/\d,\d\d/);
    expect(ticket).not.toHaveTextContent('COMER');
    expect(ticket).not.toHaveTextContent('VIAGEM');
  });

  it('COMER/VIAGEM vem depois dos itens e logo antes do total, fora do cabeçalho (2026-11-10)', () => {
    render(
      <Ticket
        receipt={fullReceipt(
          orderFixture({
            dayNumber: 4,
            type: 'COUNTER',
            diningOption: 'EAT_IN',
            items: [SALADA],
            amount: '47.60',
          }),
          DAY,
        )}
      />,
    );
    const dining = screen.getByText('COMER');
    const total = screen.getByText('Total');
    const firstItem = screen.getByText(/X Salada/);
    expect(dining.closest('.ticket-head')).toBeNull();
    expect(firstItem.compareDocumentPosition(dining)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(dining.compareDocumentPosition(total)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it('na ADIÇÃO também: depois dos itens novos e antes do total', () => {
    const after = orderFixture({
      type: 'COUNTER',
      diningOption: 'TAKEAWAY',
      items: [
        SALADA,
        storedItem(storedLine('Coca Cola 2l', 'Bebidas', 1, '15.00')),
      ],
    });
    render(<Ticket receipt={addedReceipt(after, [SALADA], DAY)} />);
    const dining = screen.getByText('VIAGEM');
    expect(
      screen.getByText(/Coca Cola 2l/).compareDocumentPosition(dining),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(dining.compareDocumentPosition(screen.getByText('Total'))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it('no balcão destaca COMER ou VIAGEM; entrega não mostra', () => {
    const { unmount } = render(
      <Ticket
        receipt={fullReceipt(
          orderFixture({
            dayNumber: 1,
            type: 'COUNTER',
            diningOption: 'EAT_IN',
          }),
          DAY,
        )}
      />,
    );
    expect(screen.getByText('COMER')).toHaveClass('ticket-dining');
    unmount();

    const { unmount: unmount2 } = render(
      <Ticket
        receipt={fullReceipt(
          orderFixture({
            dayNumber: 2,
            type: 'COUNTER',
            diningOption: 'TAKEAWAY',
          }),
          DAY,
        )}
      />,
    );
    expect(screen.getByText('VIAGEM')).toHaveClass('ticket-dining');
    unmount2();

    render(
      <Ticket
        receipt={fullReceipt(
          orderFixture({
            dayNumber: 3,
            type: 'DELIVERY',
            customerId: 5,
          }),
          DAY,
        )}
      />,
    );
    expect(screen.queryByText('COMER')).not.toBeInTheDocument();
    expect(screen.queryByText('VIAGEM')).not.toBeInTheDocument();
  });

  it('a ADIÇÃO mostra a faixa no topo, só os itens novos e o total novo do pedido (2026-11-08)', () => {
    const coca = storedItem(
      storedLine('Coca Cola 600ml', 'Refrigerantes', 1, '7.00'),
    );
    render(
      <Ticket
        receipt={addedReceipt(
          orderFixture({
            dayNumber: 7,
            amount: '24.80',
            items: [SALADA, coca],
          }),
          [SALADA],
          DAY,
        )}
      />,
    );
    expect(screen.getByText('ADIÇÃO')).toBeInTheDocument();
    expect(screen.getByText('1 Coca Cola 600ml')).toBeInTheDocument();
    expect(screen.queryByText(/X Salada/)).toBeNull();
    expect(screen.queryByText(/SAIU/)).toBeNull();
    expect(screen.getByText('R$ 24,80')).toBeInTheDocument();
  });
});
