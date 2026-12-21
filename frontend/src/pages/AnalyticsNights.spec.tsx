import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { ApiContext } from '../api/api-context';
import type { ClosingReport, PeriodReport } from '../api/types';
import { RequireAdmin } from '../components/RequireAdmin';
import { FakeApiClient } from '../test-support/fake-api-client';
import { FakeAuth } from '../test-support/FakeAuth';
import { AnalyticsPage } from './AnalyticsPage';
import { HistoryRedirect } from './HistoryRedirect';

const TODAY = new Date(2026, 8, 22);

function day(date: string, total: string, status: 'OPEN' | 'CLOSED') {
  return {
    businessDate: date,
    status,
    orders: { count: 2, total },
    splitOrdersCount: 0,
    ordersWithoutFiado: { count: 2, total },
    revenue: total,
    byPaymentMethod: [],
    withoutPaymentMethod: { count: 0, total: '0.00' },
    delivery: { count: 1, feesTotal: '3.00' },
    motoboy: { dailyRate: '40.00', deliveryFees: '3.00', totalCost: '43.00' },
    expenses: { count: 1, total: '10.00' },
    fiadoReceived: { count: 0, total: '0.00', extra: '0.00', received: '0.00' },
    drawer: {
      openingCash: null,
      cashTolerance: '2.00',
      countRequired: false,
      toCount: [],
      check: null,
    },
  } satisfies ClosingReport;
}

function report(days: ClosingReport[]): PeriodReport {
  return {
    from: '2026-09-22',
    to: '2026-09-28',
    days,
    splitOrdersCount: 0,
    totals: {
      orders: { count: 4, total: '999.99' },
      revenue: '300.50',
      byPaymentMethod: [],
      withoutPaymentMethod: { count: 0, total: '0.00' },
      delivery: { count: 2, feesTotal: '6.00' },
      motoboy: {
        dailyRates: '80.00',
        deliveryFees: '6.00',
        totalCost: '86.00',
      },
      expenses: { count: 2, total: '20.00' },
    },
  };
}

/**
 * O Histórico virou a aba "Noites" da Análise (2026-10-11): os testes abrem a Análise nela,
 * com os mesmos filtros que a URL antiga trazia.
 */
function renderHistory(api: FakeApiClient, path = '/historico') {
  const query = path.split('?')[1];
  const url = `/analise?aba=noites${query ? `&${query}` : ''}`;
  render(
    <ApiContext.Provider value={api}>
      <FakeAuth role="ADMIN">
        <MemoryRouter initialEntries={[url]}>
          <AnalyticsPage today={TODAY} />
        </MemoryRouter>
      </FakeAuth>
    </ApiContext.Provider>,
  );
}

const twoDays = () =>
  report([
    day('2026-09-22', '100.00', 'CLOSED'),
    day('2026-09-23', '200.50', 'OPEN'),
  ]);

describe('Análise: aba Noites (o antigo Histórico)', () => {
  it('a coluna Faturamento lê o faturamento, não a soma dos pedidos (2026-11-01)', async () => {
    const api = new FakeApiClient();
    const sold = {
      ...day('2026-09-22', '183.90', 'CLOSED'),
      revenue: '0.00',
    };
    api.periodReport = report([sold]);
    renderHistory(api);
    expect(await screen.findByText('ter 22/09')).toBeInTheDocument();
    expect(screen.getByText('R$ 0,00')).toBeInTheDocument();
    expect(screen.queryByText('R$ 183,90')).toBeNull();
  });

  it('pede a semana de terça a segunda e mostra dias e totais da API', async () => {
    const api = new FakeApiClient();
    api.periodReport = twoDays();
    renderHistory(api);
    expect(await screen.findByText('ter 22/09')).toBeInTheDocument();
    expect(api.lines).toContain('GET /reports?from=2026-09-22&to=2026-09-28');
    expect(screen.getByText('R$ 100,00')).toBeInTheDocument();
    expect(screen.getByText('R$ 300,50')).toBeInTheDocument();
    expect(screen.getByText('Total do período')).toBeInTheDocument();
  });

  it('trocar para o mês busca o período do mês', async () => {
    const api = new FakeApiClient();
    api.periodReport = twoDays();
    renderHistory(api);
    await screen.findByText('ter 22/09');
    await userEvent.click(screen.getByLabelText('Mês'));
    await waitFor(() =>
      expect(api.lines).toContain('GET /reports?from=2026-09-01&to=2026-09-30'),
    );
  });

  it('‹ no mês busca o mês anterior inteiro', async () => {
    const api = new FakeApiClient();
    api.periodReport = twoDays();
    renderHistory(api);
    await screen.findByText('ter 22/09');
    await userEvent.click(screen.getByLabelText('Mês'));
    await userEvent.click(screen.getByRole('button', { name: 'Mês anterior' }));

    expect(screen.getByText('Ago 2026')).toBeInTheDocument();
    await waitFor(() =>
      expect(api.lines).toContain('GET /reports?from=2026-08-01&to=2026-08-31'),
    );
  });

  it('mostra estado vazio quando não há fechamentos', async () => {
    const api = new FakeApiClient();
    api.periodReport = report([]);
    renderHistory(api);
    expect(
      await screen.findByText('Nenhum fechamento no período'),
    ).toBeInTheDocument();
  });

  it('mostra o erro e tenta de novo', async () => {
    const api = new FakeApiClient();
    api.periodReport = twoDays();
    api.periodFails = true;
    renderHistory(api);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Falha ao gerar',
    );
    api.periodFails = false;
    await userEvent.click(
      screen.getByRole('button', { name: 'Tentar de novo' }),
    );
    expect(await screen.findByText('ter 22/09')).toBeInTheDocument();
  });

  it('vindo da Análise, abre no período e só no dia da semana pedido', async () => {
    const api = new FakeApiClient();
    api.periodReport = twoDays();
    renderHistory(api, '/historico?de=2026-09-01&ate=2026-09-30&dia=4');
    await screen.findByText('Total das quintas');
    expect(api.lines).toContain(
      'GET /reports?from=2026-09-01&to=2026-09-30&weekday=4',
    );
    expect(screen.getByLabelText('Personalizado')).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Qui' })).toBeChecked();
  });

  it('trocar o dia da semana busca de novo; "Todos" tira o filtro', async () => {
    const api = new FakeApiClient();
    api.periodReport = twoDays();
    renderHistory(api);
    await screen.findByText('Total do período');
    await userEvent.click(screen.getByRole('radio', { name: 'Sex' }));
    expect(await screen.findByText('Total das sextas')).toBeInTheDocument();
    expect(api.lines).toContain(
      'GET /reports?from=2026-09-22&to=2026-09-28&weekday=5',
    );
    await userEvent.click(screen.getByRole('radio', { name: 'Todos' }));
    expect(await screen.findByText('Total do período')).toBeInTheDocument();
  });

  it('cada dia leva à análise daquele dia', async () => {
    const api = new FakeApiClient();
    api.periodReport = twoDays();
    renderHistory(api);
    const link = await screen.findByRole('link', {
      name: 'Ver como foi ter 22/09',
    });
    expect(link).toHaveAttribute(
      'href',
      '/analise?de=2026-09-22&ate=2026-09-22',
    );
  });

  it('reabrir pede confirmação; confirmado, a linha passa a Aberto', async () => {
    const api = new FakeApiClient();
    // A Análise é do admin: reabre sem a janela da senha.
    api.role = 'ADMIN';
    api.periodReport = twoDays();
    renderHistory(api);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Reabrir 2026-09-22' }),
    );
    expect(api.lines).not.toContain('POST /closings/2026-09-22/reopen');
    await userEvent.click(
      screen.getByRole('button', { name: 'Confirmar reabertura 2026-09-22' }),
    );
    expect(
      await screen.findByRole('button', { name: 'Fechar 2026-09-22' }),
    ).toBeInTheDocument();
    expect(api.lines).toContain('POST /closings/2026-09-22/reopen');
  });

  it('fechar um dia aberto pede confirmação antes de chamar a API', async () => {
    const api = new FakeApiClient();
    api.periodReport = twoDays();
    renderHistory(api);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Fechar 2026-09-23' }),
    );
    expect(api.lines).not.toContain('POST /closings/2026-09-23/close');
    await userEvent.click(
      screen.getByRole('button', { name: 'Confirmar fechamento 2026-09-23' }),
    );
    await waitFor(() =>
      expect(api.lines).toContain('POST /closings/2026-09-23/close'),
    );
  });

  it('noite sem expediente aparece como "Sem expediente" no lugar de Aberto/Fechado, e o admin ainda pode fechar', async () => {
    const api = new FakeApiClient();
    const noBusinessDay: ClosingReport = {
      ...day('2026-11-02', '0.00', 'OPEN'),
      noBusiness: true,
      orders: { count: 0, total: '0.00' },
      ordersWithoutFiado: { count: 0, total: '0.00' },
      revenue: '0.00',
      motoboy: { dailyRate: '0.00', deliveryFees: '0.00', totalCost: '0.00' },
      expenses: { count: 1, total: '45.00' },
    };
    api.periodReport = report([noBusinessDay]);
    renderHistory(api);
    expect(await screen.findByText('seg 02/11')).toBeInTheDocument();
    expect(screen.getByText('Sem expediente')).toBeInTheDocument();
    expect(screen.queryByText('Aberto')).toBeNull();
    expect(screen.queryByText('Fechado')).toBeNull();
    expect(screen.getByRole('button', { name: /Fechar/ })).toBeInTheDocument();
    expect(screen.getByText('R$ 45,00')).toBeInTheDocument();
  });

  it('período personalizado de mais de 366 dias mostra o problema e não chama a API', async () => {
    const api = new FakeApiClient();
    api.periodReport = twoDays();
    renderHistory(api, '/historico?de=2025-01-01&ate=2026-09-30');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'mais de 366 dias',
    );
    expect(api.lines.filter((line) => line.startsWith('GET /reports'))).toEqual(
      [],
    );
  });
});

function ShowLocation() {
  const location = useLocation();
  return <p>{`em ${location.pathname}${location.search}`}</p>;
}

describe('HistoryRedirect', () => {
  it('o endereço antigo do Histórico abre a aba Noites da Análise com os filtros', () => {
    render(
      <MemoryRouter
        initialEntries={['/historico?de=2026-09-01&ate=2026-09-30&dia=4']}
      >
        <Routes>
          <Route path="/historico" element={<HistoryRedirect />} />
          <Route path="/analise" element={<ShowLocation />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(
      screen.getByText(
        'em /analise?aba=noites&de=2026-09-01&ate=2026-09-30&dia=4',
      ),
    ).toBeInTheDocument();
  });
});

describe('RequireAdmin', () => {
  function renderAt(role: 'ADMIN' | 'CAIXA') {
    render(
      <FakeAuth role={role}>
        <MemoryRouter initialEntries={['/historico']}>
          <Routes>
            <Route element={<RequireAdmin />}>
              <Route path="/historico" element={<p>tela do admin</p>} />
            </Route>
            <Route path="/caixa" element={<p>tela do caixa</p>} />
          </Routes>
        </MemoryRouter>
      </FakeAuth>,
    );
  }

  it('deixa o admin entrar', () => {
    renderAt('ADMIN');
    expect(screen.getByText('tela do admin')).toBeInTheDocument();
  });

  it('manda o caixa de volta para /caixa', () => {
    renderAt('CAIXA');
    expect(screen.getByText('tela do caixa')).toBeInTheDocument();
  });
});
