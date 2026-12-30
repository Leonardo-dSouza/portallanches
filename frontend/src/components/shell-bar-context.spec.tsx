import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { HttpMethod } from '../api/api-client';
import { writeCashLayout } from '../cash-layout/cash-layout-choice';
import { FakeApiClient } from '../test-support/fake-api-client';
import {
  APP_NIGHT,
  renderCashierApp,
  switchLayout,
} from '../test-support/render-cashier-app';

/** O "Caixa" só existe na barra de cima; no canto das abas não há link para a tela aberta. */
const topBar = () => screen.queryByRole('link', { name: 'Caixa' });

/** Segura a leitura da noite até `answer`, para olhar a tela carregando. */
class SlowNightApi extends FakeApiClient {
  answer: (error?: Error) => void = () => undefined;
  private readonly answered = new Promise<void>((resolve, reject) => {
    this.answer = (error) => (error ? reject(error) : resolve());
  });

  override async request<T>(
    method: HttpMethod,
    path: string,
    body?: unknown,
  ): Promise<T> {
    if (path.startsWith('/closings/today')) await this.answered;
    return super.request<T>(method, path, body);
  }
}

/** Do Estoque para o Caixa já no layout novo, com a noite ainda carregando. */
async function openLoadingNight() {
  writeCashLayout(localStorage, 'board');
  const api = new SlowNightApi();
  await renderCashierApp(api, '/estoque', /Estoque/);
  await userEvent.click(screen.getByRole('link', { name: 'Caixa' }));
  return api;
}

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'], now: APP_NIGHT });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('useOwnShellBar', () => {
  it('no layout novo a barra de cima sai; no antigo ela volta', async () => {
    await renderCashierApp();
    expect(topBar()).toBeInTheDocument();
    await switchLayout('Layout novo');
    expect(topBar()).toBeNull();
    await switchLayout('Layout antigo');
    expect(topBar()).toBeInTheDocument();
  });

  it('ir ao Estoque pelo canto das abas traz a barra de volta', async () => {
    await renderCashierApp();
    await switchLayout('Layout novo');
    await userEvent.click(screen.getByRole('link', { name: 'Estoque' }));
    expect(
      await screen.findByRole('heading', { name: /Estoque/ }),
    ).toBeInTheDocument();
    expect(topBar()).toBeInTheDocument();
  });

  it('a barra já não aparece enquanto a noite carrega', async () => {
    const api = await openLoadingNight();
    expect(screen.getByLabelText('Carregando…')).toBeInTheDocument();
    expect(topBar()).toBeNull();
    api.answer();
    expect(await screen.findByRole('tab', { name: /^Quadro/ })).toBeVisible();
    expect(topBar()).toBeNull();
  });

  it('se a noite não carrega, a barra volta', async () => {
    const api = await openLoadingNight();
    api.answer(new Error('sem conexão'));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(topBar()).toBeInTheDocument();
  });
});
