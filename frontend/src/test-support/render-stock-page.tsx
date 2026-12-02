import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiContext } from '../api/api-context';
import type { StockFlags, StockItem, Supply, UserRole } from '../api/types';
import { AuthContext } from '../auth/auth-context';
import { FakeApiClient } from './fake-api-client';
import { StockPage } from '../pages/StockPage';

export const NO_FLAGS: StockFlags = {
  expired: false,
  expiringSoon: false,
  belowMin: false,
  outOfStock: false,
  oversold: false,
};

export const stockItem = (
  supplyId: number,
  name: string,
  overrides: Partial<StockItem> = {},
): StockItem => ({
  supplyId,
  name,
  sectionId: null,
  countUnit: 'un',
  minStock: null,
  quantity: '10',
  lots: [],
  nextExpiry: null,
  lastMovement: null,
  oversold: null,
  flags: NO_FLAGS,
  ...overrides,
});

export const supply = (
  id: number,
  name: string,
  packages: Supply['packages'] = [],
): Supply => ({
  id,
  name,
  countUnit: 'un',
  minStock: null,
  unitCost: null,
  deductOnSale: true,
  dailyCount: false,
  sectionId: null,
  saleProduct: null,
  active: true,
  packages,
});

export function fakeStockApi(): FakeApiClient {
  const api = new FakeApiClient();
  api.supplies = [
    supply(1, 'iT Laranja 2L', [{ name: 'fardo', quantity: '6' }]),
    supply(2, 'Leite condensado'),
    supply(3, 'Calabresa fatiada'),
  ];
  api.stockItems = [
    stockItem(1, 'iT Laranja 2L', {
      lots: [{ id: 10, remaining: '10', expiresOn: '2026-09-26' }],
      nextExpiry: '2026-09-26',
      flags: { ...NO_FLAGS, expiringSoon: true },
    }),
    stockItem(2, 'Leite condensado', {
      quantity: '2',
      minStock: '4',
      flags: { ...NO_FLAGS, belowMin: true },
    }),
    stockItem(3, 'Calabresa fatiada'),
  ];
  return api;
}

export async function renderStock(
  api = fakeStockApi(),
  role: UserRole = 'CAIXA',
): Promise<FakeApiClient> {
  api.role = role;
  render(
    <AuthContext.Provider
      value={{
        status: 'authenticated',
        user: { id: 1, name: role === 'ADMIN' ? 'Admin' : 'Caixa', role },
        login: async () => {},
        logout: async () => {},
      }}
    >
      <ApiContext.Provider value={api}>
        <StockPage today="2026-09-25" />
      </ApiContext.Provider>
    </AuthContext.Provider>,
  );
  await screen.findByRole('heading', { name: 'Estoque' });
  return api;
}

export const typeStockInput = (label: string, text: string) =>
  userEvent.type(screen.getByLabelText(label), text);
export const clickStockButton = (name: string) =>
  userEvent.click(screen.getByRole('button', { name }));
export const postedTo = (api: FakeApiClient, path: string) =>
  api.calls
    .filter((c) => c.method === 'POST' && c.path === path)
    .map((c) => c.body);

export { fakeStockApi as fakeApi, renderStock as renderStockPage };
