/** Apoio dos specs da página do Caixa (pedidos e o resto), divididos por tamanho. */
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { ApiContext } from '../api/api-context';
import type { Product } from '../api/types';
import { CashierPage } from '../pages/CashierPage';
import type { CashLayout } from '../cash-layout/cash-layout-choice';
import { CashLayoutContext } from '../cash-layout/cash-layout-context';
import { FakeAuth } from './FakeAuth';
import { FakeCashLayout } from './fake-cash-layout';
import { FakeApiClient } from './fake-api-client';
import { FakeReceiptPrinter } from './fake-receipt-printer';
import { createSettingsApi } from '../api/settings-api';
import { EventStreamContext } from '../api/event-stream-context';
import { FakeEventStream } from './fake-event-stream';
import { PrinterContext } from '../print/printer-context';
import type { ReceiptPrinter } from '../print/receipt-printer';
import { AppSettingsProvider } from '../settings/AppSettingsProvider';
import { TextExportContext } from '../cash/text-export-context';
import type { TextExport } from '../stock/text-export';
import { FakeTextExport } from './fake-stock-export';

const product = (
  id: number,
  name: string,
  categoryName: string,
  menuNumber: number | null,
  salePrice: string,
): Product => ({
  id,
  name,
  categoryName,
  categoryId: 1,
  menuNumber,
  salePrice,
  profitPercent: null,
  ifoodPrice: null,
  active: true,
  description: null,
  components: [],
  bundleItems: [],
  cmv: '0.00',
  cmvComplete: true,
  cmvPercent: null,
});

/** Cardápio dos testes da página do Caixa: 9 tradicional e 9 artesanal (mesmo número), e bebidas sem número. */
export const MENU: Product[] = [
  product(1, 'X Salada', 'Tradicional', 9, '17.80'),
  product(2, 'X Salada', 'Artesanal', 9, '25.90'),
  product(5, 'Coca Cola 600ml', 'Refrigerantes', null, '7.00'),
  product(6, 'Coca Cola 2l', 'Refrigerantes', null, '12.00'),
];

function withCashLayout(layout: CashLayout, page: ReactNode): ReactNode {
  if (layout === 'classic') return page;
  return (
    <CashLayoutContext.Provider value={new FakeCashLayout(layout)}>
      {page}
    </CashLayoutContext.Provider>
  );
}

/**
 * O caixa com a API, a impressora e a área de transferência fakes (a impressora guarda as
 * comandas "impressas"; a área de transferência, as mensagens copiadas).
 */
export async function renderCashier(
  api = new FakeApiClient(),
  printer: ReceiptPrinter = new FakeReceiptPrinter(),
  textExport: TextExport = new FakeTextExport(),
  /** Rota inicial, ex. o link do "Preço a conferir" (`/caixa?data=…&gasto=…`). */
  route = '/caixa',
  /** Sem ele, o Caixa abre como sempre foi (o contexto nem é montado). */
  layout: CashLayout = 'classic',
) {
  if (api.products.length === 0) api.products = MENU;
  const fakeStream = new FakeEventStream();
  render(
    <MemoryRouter initialEntries={[route]}>
      <ApiContext.Provider value={api}>
        <EventStreamContext.Provider value={fakeStream.opener}>
          <PrinterContext.Provider value={printer}>
            <TextExportContext.Provider value={textExport}>
              <FakeAuth role={api.role}>
                {/* Como no AppShell: a marca e as abreviações vêm do `/settings` do fake. */}
                <AppSettingsProvider settings={createSettingsApi(api)}>
                  {withCashLayout(layout, <CashierPage today="2026-09-22" />)}
                </AppSettingsProvider>
              </FakeAuth>
            </TextExportContext.Provider>
          </PrinterContext.Provider>
        </EventStreamContext.Provider>
      </ApiContext.Provider>
    </MemoryRouter>,
  );
  await screen.findByRole('heading', { name: /^Caixa de / });
  return api;
}

export const type = (label: string, text: string) =>
  userEvent.type(screen.getByLabelText(label), text);
export const click = (name: string) =>
  userEvent.click(screen.getByRole('button', { name }));
export const postedBodies = (api: FakeApiClient, path: string) =>
  api.calls
    .filter((c) => c.method === 'POST' && c.path === path)
    .map((c) => c.body);

/** Nome, rua e número da casa (o número é obrigatório na entrega; vazio = não digita). */
export async function fillCustomer(
  name: string,
  street: string,
  houseNumber = '10',
) {
  await type('Nome do cliente', name);
  await type('Rua', street);
  if (houseNumber) await type('Número', houseNumber);
}

/**
 * Lança só pelo teclado, como no fim da noite: itens (cada um com Enter; o primeiro já no
 * Item), depois Enter com o Qtd e o Item vazios vai para o pagamento, a tecla 1 escolhe a
 * primeira forma e Enter salva.
 */
export async function addOrderByKeyboard(items = '9{Enter}') {
  await userEvent.click(screen.getByLabelText('Item'));
  await userEvent.keyboard(`${items}{Enter}{Enter}1{Enter}`);
}

export const ONE_X_SALADA = [{ productId: 1, quantity: 1 }];

/** Abre o calendário da "Data do caixa" e escolhe o dia pelo nome por extenso. */
export async function pickCashDate(dayLabel: string) {
  await userEvent.click(screen.getByRole('button', { name: /^Data do caixa/ }));
  await userEvent.click(screen.getByRole('button', { name: dayLabel }));
}

/** "+"/"-" do bloco numérico no campo Item (o user-event não tem os códigos do numérico). */
export function pressNumpad(key: '+' | '-') {
  const code = key === '+' ? 'NumpadAdd' : 'NumpadSubtract';
  fireEvent.keyDown(screen.getByLabelText('Item'), { key, code });
}

/**
 * Escolhe o Status da lista de pedidos (2026-12-17: o cancelado só aparece em Status Cancelado).
 *
 * @example await filterOrdersByStatus('canceled')
 */
export async function filterOrdersByStatus(
  status: 'preparing' | 'done' | 'canceled',
) {
  await userEvent.selectOptions(
    await screen.findByRole('combobox', { name: 'Filtrar por status' }),
    status,
  );
}
