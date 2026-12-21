import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FakeApiClient } from '../test-support/fake-api-client';
import { click, renderCashier } from '../test-support/render-cashier';

const AFTER_MIDNIGHT = new Date(2026, 8, 22, 0, 36);
const BEFORE_MIDNIGHT = new Date(2026, 8, 22, 23, 50);
const CLOSED_NIGHT_PATH = '/closings/today?date=2026-09-22';

function countingApi(nightAfterClose: string | null) {
  const api = new FakeApiClient();
  api.nightAfterClose = nightAfterClose;
  api.drawer = {
    openingCash: '30.00',
    cashTolerance: '2.00',
    countRequired: true,
    toCount: [{ paymentMethodId: 2, name: 'Dinheiro', isCash: true }],
    check: null,
  };
  return api;
}

/** Conta a gaveta no Relatório e fecha a noite. */
async function countAndClose() {
  await userEvent.click(screen.getByRole('tab', { name: /Relatório/ }));
  await userEvent.type(await screen.findByLabelText(/Dinheiro/), '113,40');
  await click('Conferir e fechar');
}

/** As linhas `MÉTODO caminho` depois do POST que fechou a noite. */
function linesAfterClose(api: FakeApiClient) {
  const closedAt = api.lines.findIndex((line) =>
    line.startsWith('POST /closings/today/close'),
  );
  expect(closedAt).toBeGreaterThanOrEqual(0);
  return api.lines.slice(closedAt + 1);
}

const nightHeading = (name: string) => screen.findByRole('heading', { name });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(AFTER_MIDNIGHT);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Caixa: fechar a noite depois da meia-noite (regressão 2026-12-21)', () => {
  it('fechar de madrugada fica na noite fechada, no Relatório', async () => {
    const api = await renderCashier(countingApi('2026-09-23'));
    await countAndClose();

    expect(await screen.findByText('Fechado')).toBeInTheDocument();
    expect(
      await nightHeading('Caixa de 22/09/2026 - Terça'),
    ).toBeInTheDocument();
    expect(await nightHeading('Conferência')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Conferir e fechar' }),
    ).not.toBeInTheDocument();
    expect(linesAfterClose(api)).toContain(`GET ${CLOSED_NIGHT_PATH}`);
  });

  it('o caixa volta da noite fechada para a noite nova', async () => {
    await renderCashier(countingApi('2026-09-23'));
    await countAndClose();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Voltar para hoje' }),
    );

    expect(
      await nightHeading('Caixa de 23/09/2026 - Quarta'),
    ).toBeInTheDocument();
    expect(screen.getByText('Aberto')).toBeInTheDocument();
  });

  it('fechar antes da meia-noite segue no hoje ao vivo', async () => {
    vi.setSystemTime(BEFORE_MIDNIGHT);
    const api = await renderCashier(countingApi(null));
    await countAndClose();

    expect(await screen.findByText('Fechado')).toBeInTheDocument();
    expect(
      await nightHeading('Caixa de 22/09/2026 - Terça'),
    ).toBeInTheDocument();
    expect(api.lines.join('\n')).not.toContain('/closings/today?date=');
  });

  it('admin com data escolhida fecha e só recarrega', async () => {
    const api = countingApi(null);
    api.role = 'ADMIN';
    await renderCashier(api, undefined, undefined, '/caixa?data=2026-09-20');
    await countAndClose();

    await waitFor(() =>
      expect(linesAfterClose(api)).toContain(
        'GET /closings/today?date=2026-09-20',
      ),
    );
    expect(linesAfterClose(api)).not.toContain('GET /closings/today');
  });
});
