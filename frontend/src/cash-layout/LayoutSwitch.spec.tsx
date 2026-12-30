import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FakeMediaQueryList } from '../test-support/fake-media-query';
import { click, type } from '../test-support/render-cashier';
import {
  APP_NIGHT,
  renderCashierApp,
  switchLayout,
} from '../test-support/render-cashier-app';

const KEY = 'portallanches.caixa.layout';
const WIDE = '(min-width: 64rem)';
const QUESTION =
  'Há um lançamento pela metade. Trocar de layout apaga o que foi digitado.';

const layoutKey = (name: string) => screen.queryByRole('button', { name });
const question = () => screen.queryByText(QUESTION);
/** O layout antigo é o único com a aba Pedidos. */
const isClassic = () =>
  screen.queryByRole('tab', { name: /^Pedidos/ }) !== null;

/** Uma janela com largura controlada (só a consulta do layout responde "larga"). */
function stubWindowWidth(wide: boolean): FakeMediaQueryList {
  const layoutQuery = new FakeMediaQueryList(WIDE, wide);
  vi.stubGlobal('matchMedia', (query: string) =>
    query === WIDE ? layoutQuery : new FakeMediaQueryList(query, false),
  );
  return layoutQuery;
}

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(APP_NIGHT);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('LayoutSwitch', () => {
  it('em /caixa mostra "Layout novo"; o clique troca sem recarregar, vira "Layout antigo" e grava a escolha', async () => {
    const api = await renderCashierApp();
    const reads = api.calls.length;
    await switchLayout('Layout novo');
    expect(isClassic()).toBe(false);
    expect(localStorage.getItem(KEY)).toBe('novo');
    await switchLayout('Layout antigo');
    expect(isClassic()).toBe(true);
    expect(localStorage.getItem(KEY)).toBe('antigo');
    await click('Configurações');
    expect(layoutKey('Layout novo')).toBeInTheDocument();
    // O dia não é lido de novo: só as leituras da própria comanda (ruas, insumos) podem repetir.
    const again = api.calls.slice(reads).map((call) => call.path);
    expect(again.filter((path) => path.startsWith('/closings'))).toEqual([]);
  });

  it('em /estoque não aparece', async () => {
    await renderCashierApp(undefined, '/estoque', /Estoque/);
    await click('Configurações');
    expect(layoutKey('Layout novo')).toBeNull();
  });

  it('largura inicial abaixo de 1024 px: não aparece, e vale o antigo mesmo com "novo" gravado', async () => {
    stubWindowWidth(false);
    localStorage.setItem(KEY, 'novo');
    await renderCashierApp();
    expect(isClassic()).toBe(true);
    await click('Configurações');
    expect(layoutKey('Layout novo')).toBeNull();
    expect(layoutKey('Layout antigo')).toBeNull();
  });

  it('a janela encolher depois de aberta não troca o layout', async () => {
    const layoutQuery = stubWindowWidth(true);
    localStorage.setItem(KEY, 'novo');
    await renderCashierApp();
    act(() => layoutQuery.setMatches(false));
    expect(isClassic()).toBe(false);
    await click('Configurações');
    expect(layoutKey('Layout antigo')).toBeInTheDocument();
  });
});

const STARTS: Record<string, () => Promise<void>> = {
  pedido: () => type('Item', 'coca'),
  edição: async () => {
    await userEvent.click(screen.getAllByRole('button', { name: 'Editar' })[0]);
    await type('Nome', 'Ana');
  },
  gasto: async () => {
    await userEvent.click(screen.getByRole('tab', { name: /^Gastos/ }));
    await type('Valor', '12');
  },
  consumo: async () => {
    await userEvent.click(screen.getByRole('tab', { name: /^Consumo/ }));
    await type('Para quem', 'Bia');
  },
};

/** Um pedido de balcão salvo, para haver o que editar. */
async function saveCounterOrder() {
  await userEvent.click(screen.getByLabelText('Item'));
  await userEvent.keyboard('9{Enter}{Enter}{Enter}1{Enter}');
  await screen.findByRole('button', { name: 'Editar' });
}

describe('LayoutSwitch com lançamento pela metade', () => {
  it('abre a pergunta; "Continuar aqui" mantém layout e texto', async () => {
    await renderCashierApp();
    await type('Item', 'coca');
    await switchLayout('Layout novo');
    expect(question()).toBeInTheDocument();
    await click('Continuar aqui');
    expect(question()).toBeNull();
    expect(isClassic()).toBe(true);
    expect(screen.getByLabelText('Item')).toHaveValue('coca');
  });

  it('"Trocar e apagar" troca', async () => {
    await renderCashierApp();
    await type('Item', 'coca');
    await switchLayout('Layout novo');
    await click('Trocar e apagar');
    expect(isClassic()).toBe(false);
    await switchLayout('Layout antigo');
    expect(question()).toBeNull();
    expect(screen.getByLabelText('Item')).toHaveValue('');
  });

  it.each(Object.keys(STARTS))(
    '%s pela metade conta como lançamento pela metade',
    async (kind) => {
      await renderCashierApp();
      await saveCounterOrder();
      await STARTS[kind]();
      await switchLayout('Layout novo');
      expect(question()).toBeInTheDocument();
    },
  );

  it('formulário vazio, recém-salvo ou edição sem mudança não pergunta', async () => {
    await renderCashierApp();
    await saveCounterOrder();
    await switchLayout('Layout novo');
    expect(question()).toBeNull();
    await switchLayout('Layout antigo');
    await click('Editar');
    const form = screen.getByRole('button', { name: 'Cancelar edição' });
    expect(within(document.body).getByText(/Editando/)).toBeInTheDocument();
    expect(form).toBeInTheDocument();
    await switchLayout('Layout novo');
    expect(question()).toBeNull();
  });
});
