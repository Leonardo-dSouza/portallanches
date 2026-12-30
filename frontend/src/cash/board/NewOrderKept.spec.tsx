import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError, type HttpMethod } from '../../api/api-client';
import {
  BOARD_NOW,
  boardNightApi,
  nightOrder,
} from '../../test-support/board-night';
import { FakeApiClient } from '../../test-support/fake-api-client';
import { FakeReceiptPrinter } from '../../test-support/fake-receipt-printer';
import { click, renderCashier } from '../../test-support/render-cashier';

const REFUSAL = 'O pedido #11 foi cancelado: não dá para editar';

/** Outro aparelho cancelou o pedido: a API recusa a edição. */
class CanceledElsewhereApi extends FakeApiClient {
  override async request<T>(
    method: HttpMethod,
    path: string,
    body?: unknown,
  ): Promise<T> {
    if (method === 'PUT' && path.startsWith('/orders/'))
      throw new ApiError(409, REFUSAL);
    return super.request(method, path, body);
  }
}

const goTo = (name: string) =>
  userEvent.click(screen.getByRole('tab', { name }));
/** O Caixa abre no Quadro (2026-12-29); aqui o assunto é a comanda. */
async function open(api = boardNightApi(), printer = new FakeReceiptPrinter()) {
  await renderCashier(api, printer, undefined, '/caixa', 'board');
  await goTo('Novo pedido');
  return api;
}
const isOn = (name: string) =>
  expect(screen.getByRole('tab', { name })).toHaveAttribute(
    'aria-selected',
    'true',
  );
const pickSalad = () =>
  userEvent.click(
    within(screen.getByRole('group', { name: 'Itens do cardápio' })).getByRole(
      'button',
      { name: /^X Salada/ },
    ),
  );
const salad = () => screen.queryByRole('button', { name: 'Tirar X Salada' });
const editCard = (dayNumber: number) =>
  userEvent.click(
    within(
      screen.getByRole('article', { name: `Pedido #${dayNumber}` }),
    ).getByRole('button', { name: /^Editar/ }),
  );

function repeatedIds(): string[] {
  const ids = [...document.querySelectorAll('[id]')].map((node) => node.id);
  return ids.filter((id, index) => ids.indexOf(id) !== index);
}

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'], now: BOARD_NOW });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('Novo pedido: a comanda guardada', () => {
  it('o pedido pela metade sobrevive ao Quadro e à edição de outro', async () => {
    await open();
    await pickSalad();
    await goTo('Quadro');
    await editCard(12);
    expect(
      screen.getByRole('heading', { name: /Editando #12/ }),
    ).toBeInTheDocument();
    expect(salad()).toBeNull();
    expect(repeatedIds()).toEqual([]);
    await click('Cancelar edição');
    isOn('Quadro');
    await goTo('Novo pedido');
    expect(salad()).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('Qtd')).toHaveFocus());
  });

  it('salvar a edição volta para onde estava: a Lista', async () => {
    const api = await open();
    await goTo('Lista');
    const row = screen
      .getByRole('button', { name: 'Ver pedido #11' })
      .closest('tr') as HTMLElement;
    await userEvent.click(within(row).getByRole('button', { name: /^Editar/ }));
    await userEvent.click(screen.getByRole('button', { name: /^Salvar alt/ }));
    expect(
      await screen.findByRole('searchbox', {
        name: 'Buscar por nome ou número',
      }),
    ).toBeInTheDocument();
    isOn('Lista');
    expect(api.calls.some((c) => c.path === '/orders/11')).toBe(true);
  });

  it('a edição sobrevive à troca de aba; editar outro pedido a substitui', async () => {
    await open();
    await goTo('Quadro');
    await editCard(12);
    await pickSalad();
    await goTo('Gastos');
    await goTo('Novo pedido');
    expect(salad()).toBeInTheDocument();
    await goTo('Quadro');
    await editCard(13);
    expect(
      screen.getByRole('heading', { name: /Editando #13/ }),
    ).toBeInTheDocument();
  });

  it('ligar a impressão durante uma edição vale para o pedido novo', async () => {
    const printer = new FakeReceiptPrinter();
    await open(boardNightApi(), printer);
    await goTo('Quadro');
    await editCard(12);
    await userEvent.click(
      screen.getByRole('switch', { name: 'Imprimir ao salvar' }),
    );
    await click('Cancelar edição');
    await goTo('Novo pedido');
    expect(
      screen.getByRole('button', { name: /^Salvar e imprimir/ }),
    ).toBeInTheDocument();
  });

  it('a noite vira: o pedido guardado é descartado', async () => {
    const api = await open();
    await pickSalad();
    await goTo('Gastos');
    api.currentNight = '2026-09-23';
    await click('Atualizar');
    await screen.findByRole('heading', { name: /23\/09\/2026/ });
    await goTo('Novo pedido');
    expect(salad()).toBeNull();
  });

  it('pedido cancelado em outro aparelho: o erro da API fica na comanda', async () => {
    await open(boardNightApi(new CanceledElsewhereApi()));
    await goTo('Quadro');
    await editCard(11);
    await userEvent.click(screen.getByRole('button', { name: /^Salvar alt/ }));
    expect(await screen.findByText(REFUSAL)).toBeInTheDocument();
    isOn('Novo pedido');
  });

  it('conta recebida com a edição guardada: avisa, e editar de novo abre o pedido atual', async () => {
    const warning = /mudou depois que a edição abriu/;
    await open();
    await goTo('Quadro');
    await editCard(8);
    expect(screen.queryByText(warning)).toBeNull();
    await goTo('Quadro');
    await userEvent.click(
      within(screen.getByRole('article', { name: 'Pedido #8' })).getByRole(
        'button',
        { name: 'Receber' },
      ),
    );
    await userEvent.keyboard('1{Enter}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await goTo('Novo pedido');
    expect(await screen.findByText(warning)).toBeInTheDocument();
    await goTo('Quadro');
    await editCard(8);
    expect(screen.queryByText(warning)).toBeNull();
    expect(screen.getByLabelText('PIX')).toBeChecked();
  });

  it('noite fechada: nenhuma comanda nem a aba dela', async () => {
    const api = boardNightApi();
    api.closedNights = ['2026-09-22'];
    await renderCashier(
      api,
      new FakeReceiptPrinter(),
      undefined,
      '/caixa',
      'board',
    );
    expect(screen.queryByRole('tab', { name: 'Novo pedido' })).toBeNull();
    expect(screen.queryByLabelText('Qtd')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Atrasado/ })).toBeNull();
  });
});

describe('Novo pedido: contadores', () => {
  it('Atrasado e A pagar abrem o Quadro, mesmo com a aba na Lista', async () => {
    await open();
    // O "Em preparo" saiu (2026-12-29): a aba Quadro já diz o número.
    expect(screen.queryByRole('button', { name: /^Em preparo/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'A pagar 2' })).toBeVisible();
    for (const name of [/^Atrasado/, /^A pagar/]) {
      await goTo('Lista');
      await goTo('Novo pedido');
      await userEvent.click(screen.getByRole('button', { name }));
      isOn('Quadro');
      expect(
        screen.getByRole('region', { name: 'Entrega' }),
      ).toBeInTheDocument();
    }
  });

  it('A pagar é um número só: contador e filtro contam o fiado a cobrar', async () => {
    const api = boardNightApi();
    api.fiado.due = [
      {
        orderId: 900,
        dayNumber: 7,
        businessDate: '2026-09-18',
        type: 'COUNTER',
        amount: '46.00',
        paidTotal: '20.00',
        remaining: '26.00',
        dueDate: '2026-09-22',
        customerId: 9,
        customerName: 'Nivaldo',
        customerPhone: null,
      },
    ];
    await open(api);
    // 39,20 e 34,10 do balcão mais os 26,00 que faltam do fiado.
    expect(screen.getByRole('button', { name: 'A pagar 3' })).toHaveAttribute(
      'title',
      'R$ 99,30 a receber. Abrir o quadro',
    );
    // Só na aba de tirar pedido (2026-12-29): o canto agora leva também o que era a barra de cima.
    await goTo('Gastos');
    expect(screen.queryByRole('button', { name: /^A pagar/ })).toBeNull();
    await goTo('Lista');
    // `getByRole` falha com dois: só o filtro, sem o contador do topo.
    expect(screen.getByRole('button', { name: /^A pagar ?3$/ })).toBeVisible();
  });

  it('Atrasado só fica vermelho acima de zero', async () => {
    const api = boardNightApi();
    api.orders = [nightOrder(1, 2, {})];
    await open(api);
    const late = screen.getByRole('button', { name: 'Atrasado 0' });
    expect(late).not.toHaveAttribute('data-late');
  });

  it('com atrasado, a tecla leva a marca', async () => {
    await open();
    expect(screen.getByRole('button', { name: /^Atrasado/ })).toHaveAttribute(
      'data-late',
    );
  });
});
