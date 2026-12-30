import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { apiWithAddons } from '../../test-support/addon-menu';
import { FakeApiClient } from '../../test-support/fake-api-client';
import { BREAD_MENU, COCA } from '../../test-support/order-menu';
import {
  click,
  fillCustomer,
  postedBodies,
  renderCashier,
  type,
} from '../../test-support/render-cashier';

const AUTO_PRINT_KEY = 'portallanches.caixa.imprimir-ao-salvar';

/** O Caixa abre no Quadro (2026-12-29); aqui o assunto é a comanda. */
async function open(api = new FakeApiClient()) {
  await renderCashier(api, undefined, undefined, '/caixa', 'board');
  await userEvent.click(screen.getByRole('tab', { name: 'Novo pedido' }));
  return api;
}
const group = (name: string) => within(screen.getByRole('group', { name }));
const pickCategory = (name: string) =>
  userEvent.click(group('Categorias').getByRole('button', { name }));
const itemKey = (name: RegExp) =>
  group('Itens do cardápio').getByRole('button', { name });
const lines = () =>
  within(screen.getByRole('list', { name: 'Itens do pedido' }));
const save = () =>
  userEvent.click(screen.getByRole('button', { name: /^Salvar/ }));
const quantityFocused = () =>
  waitFor(() => expect(screen.getByLabelText('Qtd')).toHaveFocus());

function apiWithBread() {
  const api = new FakeApiClient();
  api.saleMenus = { hoje: [...BREAD_MENU, { ...COCA, id: 6, stockLeft: 3 }] };
  return api;
}

beforeEach(() => localStorage.clear());

describe('Novo pedido: só com cliques', () => {
  it('categoria, item duas vezes, Pix e Salvar mandam o mesmo corpo do layout antigo', async () => {
    const api = await open();
    await pickCategory('Refrigerantes');
    await userEvent.click(itemKey(/^Coca Cola 600ml/));
    await userEvent.click(itemKey(/^Coca Cola 600ml/));
    expect(itemKey(/^Coca Cola 600ml/)).toHaveAccessibleName(/2 na comanda/);
    await quantityFocused();
    await userEvent.click(screen.getByLabelText('PIX'));
    await save();
    await waitFor(() =>
      expect(postedBodies(api, '/orders')).toEqual([
        {
          items: [{ productId: 5, quantity: 2 }],
          type: 'COUNTER',
          diningOption: 'TAKEAWAY',
          paymentMethodId: 1,
        },
      ]),
    );
  });

  it('artesanal pergunta o pão no mesmo lugar; saldo baixo aparece no botão', async () => {
    const api = await open(apiWithBread());
    await pickCategory('Artesanal');
    await userEvent.click(itemKey(/^X Salada/));
    await userEvent.click(screen.getByRole('option', { name: /Brioche/ }));
    expect(lines().getByText('Pão Brioche')).toBeInTheDocument();
    await pickCategory('Refrigerantes');
    expect(group('Itens do cardápio').getByText(/3/)).toHaveClass(
      'menu-grid-stock',
    );
    expect(postedBodies(api, '/orders')).toEqual([]);
  });

  it('Adicionais da linha abre a janela que já existe', async () => {
    await open(apiWithAddons());
    await userEvent.click(itemKey(/^X Salada/));
    await click('Adicionais, retiradas e observação de X Salada');
    expect(screen.getByRole('dialog')).toHaveTextContent('Tomate');
  });

  it('Pão e Adicionais não viram categoria, mas a busca acha o adicional', async () => {
    await open(apiWithBread());
    expect(
      group('Categorias')
        .getAllByRole('button')
        .map((key) => key.textContent),
    ).toEqual(['Tradicional', 'Artesanal', 'Refrigerantes']);
    await type('Item', 'bacon');
    expect(
      screen.getByRole('option', { name: /Add bacon/ }),
    ).toBeInTheDocument();
  });
});

describe('Novo pedido: muitas linhas', () => {
  it('a linha recém-lançada rola para a vista', async () => {
    // O jsdom não tem `scrollIntoView`.
    const shown: string[] = [];
    Element.prototype.scrollIntoView = function scrollIntoView(this: Element) {
      shown.push(this.textContent ?? '');
    };
    await open();
    await userEvent.click(itemKey(/^X Salada/));
    await pickCategory('Refrigerantes');
    await userEvent.click(itemKey(/^Coca Cola 2l/));
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    expect(shown.at(-1)).toContain('Coca Cola 2l');
  });
});

describe('Novo pedido: só no teclado', () => {
  it('Qtd, Enter, Item, Enter… e a forma pelo número, como no layout antigo', async () => {
    const api = await open();
    await quantityFocused();
    await userEvent.keyboard('{Enter}9{Enter}9.{Enter}2*coca 6{Enter}');
    await userEvent.keyboard('{Enter}{Enter}1{Enter}');
    await waitFor(() =>
      expect(postedBodies(api, '/orders')).toEqual([
        {
          items: [
            { productId: 1, quantity: 1 },
            { productId: 2, quantity: 1 },
            { productId: 5, quantity: 2 },
          ],
          type: 'COUNTER',
          diningOption: 'TAKEAWAY',
          paymentMethodId: 1,
        },
      ]),
    );
    await quantityFocused();
  });

  it('"+bacon", "-tomate", "/obs", F3, F4 e Ctrl+Enter valem', async () => {
    const api = await open(apiWithAddons());
    await quantityFocused();
    await userEvent.keyboard('{Enter}9{Enter}{Enter}+bacon{Enter}');
    await userEvent.keyboard('{Enter}-tomate{Enter}{Enter}/bem passado{Enter}');
    expect(lines().getByText('+ bacon')).toBeInTheDocument();
    expect(lines().getByText('bem passado')).toBeInTheDocument();
    await userEvent.keyboard('{F3}');
    expect(screen.getByLabelText('COMER')).toBeChecked();
    await userEvent.keyboard('{F4}');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await click('Pronto');
    await userEvent.click(screen.getByLabelText('PIX'));
    await userEvent.keyboard('{Control>}{Enter}{/Control}');
    await waitFor(() => expect(postedBodies(api, '/orders')).toHaveLength(1));
    expect(postedBodies(api, '/orders')[0]).toMatchObject({
      diningOption: 'EAT_IN',
      items: [
        {
          productId: 1,
          note: 'bem passado',
          removedSupplyIds: [2],
          addons: [{ productId: 33, quantity: 1 }],
        },
      ],
    });
  });

  it('F2 vai ao nome; Enter no último campo do cliente volta ao Qtd; F8 duas vezes limpa', async () => {
    await open();
    await quantityFocused();
    await userEvent.keyboard('{F2}');
    expect(screen.getByLabelText('Nome do cliente')).toHaveFocus();
    await userEvent.click(screen.getByLabelText('Código de entrega'));
    await userEvent.keyboard('{Enter}');
    expect(screen.getByLabelText('Qtd')).toHaveFocus();
    await userEvent.keyboard('{Enter}9{Enter}');
    await userEvent.keyboard('{F8}{F8}');
    expect(
      screen.queryByRole('list', { name: 'Itens do pedido' }),
    ).not.toBeInTheDocument();
  });
});

describe('Novo pedido: cliente da entrega', () => {
  it('preenchido e com o foco fora vira resumo; Trocar reabre com tudo', async () => {
    await open();
    await userEvent.click(screen.getByLabelText('Entrega'));
    await fillCustomer('Marina', 'Rua das Flores', '120');
    await type('Bairro', 'Centro');
    await userEvent.clear(screen.getByLabelText('Taxa'));
    await type('Taxa', '5');
    expect(screen.getByLabelText('Rua')).toBeInTheDocument();
    await userEvent.click(itemKey(/^X Salada/));
    const summary = await screen.findByRole('group', { name: 'Cliente' });
    expect(summary).toHaveTextContent('Marina');
    expect(summary).toHaveTextContent('Rua das Flores, 120, Centro');
    expect(screen.queryByLabelText('Rua')).toBeNull();
    await click('Trocar');
    expect(screen.getByLabelText('Nome do cliente')).toHaveFocus();
    expect(screen.getByLabelText('Rua')).toHaveValue('Rua das Flores');
  });

  it('escolher Entrega com o mouse já põe o cursor no Nome', async () => {
    await open();
    await userEvent.click(screen.getByLabelText('Entrega'));
    expect(screen.getByLabelText('Nome do cliente')).toHaveFocus();
  });

  it('pelas setas do teclado, o foco continua nas teclas do Tipo', async () => {
    await open();
    screen.getByLabelText('Balcão').focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByLabelText('Entrega')).toBeChecked();
    expect(screen.getByLabelText('Entrega')).toHaveFocus();
  });

  it('sem o número da casa, obrigatório, os campos continuam abertos', async () => {
    await open();
    await userEvent.click(screen.getByLabelText('Entrega'));
    await fillCustomer('Marina', 'Rua das Flores', '');
    await type('Bairro', 'Centro');
    await userEvent.click(itemKey(/^X Salada/));
    await quantityFocused();
    expect(screen.getByLabelText('Número')).toBeInTheDocument();
  });
});

describe('Novo pedido: salvar', () => {
  it('fica em Novo pedido e diz o número; o aviso some no próximo item', async () => {
    await open();
    await userEvent.click(itemKey(/^X Salada/));
    await userEvent.click(screen.getByLabelText('PIX'));
    await save();
    expect(await screen.findByText('Pedido #1 salvo')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Novo pedido' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await userEvent.click(itemKey(/^X Salada/));
    expect(screen.queryByText('Pedido #1 salvo')).toBeNull();
  });

  it('"Salvar e imprimir" com a impressão ligada e "Salvar pedido" desligada', async () => {
    await open();
    expect(
      screen.getByRole('button', { name: /^Salvar pedido/ }),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole('switch', { name: 'Imprimir ao salvar' }),
    );
    expect(
      screen.getByRole('button', { name: /^Salvar e imprimir/ }),
    ).toBeInTheDocument();
    expect(localStorage.getItem(AUTO_PRINT_KEY)).toBe('sim');
  });
});
