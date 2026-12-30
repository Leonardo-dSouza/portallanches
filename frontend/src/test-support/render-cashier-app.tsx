/** O app inteiro (cabeçalho e rotas de verdade) com a API fake, para o que passa pelo AppShell. */
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ApiContext } from '../api/api-context';
import { EventStreamContext } from '../api/event-stream-context';
import { App } from '../App';
import { TextExportContext } from '../cash/text-export-context';
import { PrinterContext } from '../print/printer-context';
import { FakeAuth } from './FakeAuth';
import { FakeApiClient } from './fake-api-client';
import { FakeEventStream } from './fake-event-stream';
import { FakeReceiptPrinter } from './fake-receipt-printer';
import { FakeTextExport } from './fake-stock-export';
import { click, MENU } from './render-cashier';

/** A noite do `FakeApiClient`, às 20h: o app usa a data do computador. */
export const APP_NIGHT = new Date(2026, 8, 22, 20, 0);

/**
 * Abre o app numa rota e espera o título da tela.
 *
 * @example const api = await renderCashierApp(); await switchLayout('Layout novo');
 */
export async function renderCashierApp(
  api = new FakeApiClient(),
  route = '/caixa',
  title = /^Caixa de /,
) {
  if (api.products.length === 0) api.products = MENU;
  render(
    <MemoryRouter initialEntries={[route]}>
      <ApiContext.Provider value={api}>
        <EventStreamContext.Provider value={new FakeEventStream().opener}>
          <PrinterContext.Provider value={new FakeReceiptPrinter()}>
            <TextExportContext.Provider value={new FakeTextExport()}>
              <FakeAuth role={api.role}>
                <App />
              </FakeAuth>
            </TextExportContext.Provider>
          </PrinterContext.Provider>
        </EventStreamContext.Provider>
      </ApiContext.Provider>
    </MemoryRouter>,
  );
  await screen.findByRole('heading', { name: title });
  return api;
}

/**
 * Troca o layout pelo menu Configurações do cabeçalho.
 *
 * @example await switchLayout('Layout novo');
 */
export async function switchLayout(item: 'Layout novo' | 'Layout antigo') {
  await click('Configurações');
  await click(item);
}
