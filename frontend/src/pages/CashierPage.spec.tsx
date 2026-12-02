import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Order } from '../api/types';
import { FakeApiClient } from '../test-support/fake-api-client';
import {
  addOrderByKeyboard,
  click,
  pickCashDate,
  postedBodies,
  renderCashier,
  type,
} from '../test-support/render-cashier';

describe('CashierPage: gastos e fechamento', () => {
  it('lança gasto com tipo novo criando o tipo antes', async () => {
    const api = await renderCashier();
    await userEvent.click(screen.getByRole('tab', { name: 'Gastos' }));
    await type('Fornecedor ou conta', 'Embalagens');
    await type('Valor', '35,90');
    await click('Adicionar gasto');
    expect(await screen.findByText('R$ 35,90')).toBeInTheDocument();
    expect(postedBodies(api, '/expense-types')).toEqual([
      { name: 'Embalagens' },
    ]);
    expect(postedBodies(api, '/expenses')).toEqual([
      { amount: '35.90', expenseTypeId: 100 },
    ]);
  });

  it('gasto com tipo existente reaproveita o tipo, com observação', async () => {
    const api = await renderCashier();
    await userEvent.click(screen.getByRole('tab', { name: 'Gastos' }));
    await type('Fornecedor ou conta', 'gás');
    await type('Valor', '120');
    await type('Observação (opcional)', 'botijão');
    await click('Adicionar gasto');
    expect(await screen.findByText('botijão')).toBeInTheDocument();
    expect(postedBodies(api, '/expense-types')).toEqual([]);
    expect(postedBodies(api, '/expenses')).toEqual([
      { amount: '120.00', description: 'botijão', expenseTypeId: 1 },
    ]);
  });

  it('fecha o dia só após a confirmação e trava as abas', async () => {
    const api = await renderCashier();
    await userEvent.click(screen.getByRole('tab', { name: 'Relatório' }));
    await click('Fechar o dia');
    expect(api.lines).not.toContain('POST /closings/today/close');
    await click('Confirmar fechamento');
    expect(await screen.findByText('Fechado')).toBeInTheDocument();
    expect(api.lines).toContain('POST /closings/today/close');
    expect(screen.queryByRole('button', { name: 'Fechar o dia' })).toBeNull();
  });

  it('o relatório mostra os totais vindos da API', async () => {
    await renderCashier();
    await addOrderByKeyboard('9{Enter}');
    await screen.findByText('R$ 17,80');
    await userEvent.click(screen.getByRole('tab', { name: 'Relatório' }));
    const report = await screen.findByText(/Pedidos \(1\)/);
    expect(
      within(report.parentElement as HTMLElement).getAllByText('R$ 17,80'),
    ).toHaveLength(2);
  });
});

/** O calendário do caixa é só do admin desde 2026-10-15. */
function adminApi(): FakeApiClient {
  const api = new FakeApiClient();
  api.role = 'ADMIN';
  return api;
}

describe('CashierPage: escolha de data (admin)', () => {
  const SUNDAY_20 = 'domingo, 20 de setembro de 2026';

  it('trocar a data busca aquele dia e lança pedido nele', async () => {
    const api = await renderCashier(adminApi());
    await pickCashDate(SUNDAY_20);
    await screen.findByRole('heading', {
      name: 'Caixa de 20/09/2026 - Domingo',
    });
    expect(api.lines).toContain('GET /closings/today?date=2026-09-20');
    await addOrderByKeyboard();
    expect(api.lines).toContain('POST /orders?date=2026-09-20');
  });

  it('voltar para hoje remonta a tela sem data na query', async () => {
    const api = await renderCashier(adminApi());
    await pickCashDate(SUNDAY_20);
    await screen.findByRole('heading', {
      name: 'Caixa de 20/09/2026 - Domingo',
    });
    const before = api.lines.length;
    await click('Voltar para hoje');
    await screen.findByRole('heading', { name: 'Caixa de 22/09/2026 - Terça' });
    // As leituras do dia remontado vão sem data (o servidor usa o "hoje" dele).
    const reads = api.lines.slice(before);
    expect(reads).toContain('GET /expenses/today');
    expect(reads.filter((line) => line.includes('?date='))).toEqual([]);
  });

  it('data recusada pelo servidor mostra o erro e permite voltar para hoje', async () => {
    const api = adminApi();
    await renderCashier(api);
    api.rejectDate = '2026-09-20';
    await pickCashDate(SUNDAY_20);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'só acessa hoje',
    );
    await click('Voltar para hoje');
    await screen.findByRole('heading', { name: 'Caixa de 22/09/2026 - Terça' });
  });

  it('o caixa não tem calendário (fica na noite em andamento); o admin escolhe qualquer dia', async () => {
    await renderCashier();
    expect(screen.queryByRole('button', { name: /^Data do caixa/ })).toBeNull();
    cleanup();
    await renderCashier(adminApi());
    await userEvent.click(
      screen.getByRole('button', { name: /^Data do caixa/ }),
    );
    expect(
      screen.getByRole('button', { name: 'segunda, 14 de setembro de 2026' }),
    ).toBeEnabled();
  });
});

describe('CashierPage: cadastros inativados pelo admin', () => {
  it('bairro inativo sai das sugestões, mas o pedido antigo mantém o nome', async () => {
    const api = new FakeApiClient();
    const base = {
      neighborhoodKey: '',
      fee: '3.00',
      requiresDeliveryCode: false,
    };
    api.zones = [
      { id: 1, neighborhood: 'Monterrey', active: true, ...base },
      { id: 2, neighborhood: 'Antigo', active: false, ...base },
    ];
    api.orders = [
      {
        id: 1,
        type: 'DELIVERY',
        diningOption: null,
        amount: '20.00',
        items: [],
        paymentMethodId: 1,
        paymentMode: null,
        deliveryZoneId: 2,
        deliveryFee: '2.00',
        customerId: null,
        customerName: null,
        customerPhone: null,
        customerStreet: null,
        customerNumber: null,
        customerReference: null,
        deliveryCode: null,
        ifoodCode: null,
        fiadoDueDate: null,
        fiado: null,
        dayNumber: 1,
        status: 'DELIVERED',
        createdAt: '2026-09-22T23:00:00Z',
        statusChangedAt: '2026-09-22T23:00:00Z',
        canceledAt: null,
        cancelReason: null,
        changeFor: null,
        paymentParts: [],
        prepaid: false,
      },
    ] satisfies Order[];
    await renderCashier(api);
    // O bairro vai sozinho embaixo do nome desde o card 8 (a forma desceu para o valor).
    expect(screen.getByText(/^Antigo$/)).toBeInTheDocument();
    await userEvent.click(screen.getByLabelText('Entrega'));
    const suggestions = [
      ...document.querySelectorAll('#delivery-zones option'),
    ].map((option) => option.getAttribute('value'));
    expect(suggestions).toEqual(['Monterrey']);
  });

  it('forma de pagamento inativa sai da lista do caixa, mas o pedido antigo mantém o nome', async () => {
    const api = new FakeApiClient();
    api.paymentMethods = [
      {
        id: 1,
        name: 'PIX',
        active: true,
        sortOrder: 0,
        isCardTerminal: false,
        isCash: false,
        isFiado: false,
        isIfood: false,
      },
      {
        id: 2,
        name: 'Vale antigo',
        active: false,
        sortOrder: 1,
        isCardTerminal: false,
        isCash: false,
        isFiado: false,
        isIfood: false,
      },
    ];
    api.orders = [
      {
        id: 1,
        type: 'COUNTER',
        diningOption: 'TAKEAWAY',
        amount: '20.00',
        items: [],
        paymentMethodId: 2,
        paymentMode: null,
        deliveryZoneId: null,
        deliveryFee: '0.00',
        customerId: null,
        customerName: null,
        customerPhone: null,
        customerStreet: null,
        customerNumber: null,
        customerReference: null,
        deliveryCode: null,
        ifoodCode: null,
        fiadoDueDate: null,
        fiado: null,
        dayNumber: 1,
        status: 'DELIVERED',
        createdAt: '2026-09-22T23:00:00Z',
        statusChangedAt: '2026-09-22T23:00:00Z',
        canceledAt: null,
        cancelReason: null,
        changeFor: null,
        paymentParts: [],
        prepaid: false,
      },
    ] satisfies Order[];
    await renderCashier(api);
    expect(screen.getByText('Pago · Vale antigo')).toBeInTheDocument();
    const keys = within(screen.getByRole('group', { name: 'Pagamento' }))
      .getAllByRole('radio')
      .map((radio) => radio.getAttribute('aria-label'));
    // A forma inativa saiu; o A pagar (tecla 0) é do balcão, não do cadastro.
    expect(keys).toEqual(['PIX', 'A pagar', 'Dividir']);
  });
});
