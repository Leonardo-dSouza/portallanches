import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ApiContext } from '../api/api-context';
import type { CostHistoryRow, CostSupply } from '../api/cost-types';
import { FakeApiClient } from '../test-support/fake-api-client';
import { CostHistorySections } from './CostHistorySections';

const MOCK_SUPPLY: CostSupply = {
  id: 1,
  name: 'Acém',
  sectionId: 1,
  countUnit: 'kg',
  unitCost: '45.0000',
  basePrice: '45.00',
  baseQuantity: '1',
  baseLabel: 'kg',
  packages: [{ name: 'kg', quantity: '1' }],
};

const SAMPLE_HISTORY: CostHistoryRow[] = [
  {
    createdAt: '2026-11-05T15:30:00Z',
    userName: 'admin',
    oldBasePrice: '39.90',
    newBasePrice: '45.00',
    baseQuantity: '1',
    baseLabel: 'kg',
    oldUnitCost: '39.9000',
    newUnitCost: '45.0000',
  },
];

describe('CostHistorySections', () => {
  it('mostra mensagem de vazio quando o insumo não possui histórico', async () => {
    const client = new FakeApiClient();
    client.costs.historyRows = [];

    render(
      <ApiContext.Provider value={client}>
        <CostHistorySections supply={MOCK_SUPPLY} />
      </ApiContext.Provider>,
    );

    expect(
      await screen.findByText('Sem mudanças registradas ainda.'),
    ).toBeInTheDocument();
  });

  it('renderiza as linhas do histórico com preço base e custo unitário', async () => {
    const client = new FakeApiClient();
    client.costs.historyRows = SAMPLE_HISTORY;

    render(
      <ApiContext.Provider value={client}>
        <CostHistorySections supply={MOCK_SUPPLY} />
      </ApiContext.Provider>,
    );

    expect(await screen.findByText('admin')).toBeInTheDocument();
    expect(screen.getByText(/R\$ 39,90 → R\$ 45,00/)).toBeInTheDocument();
    expect(screen.getByText(/39,9000 \/kg → 45,0000 \/kg/)).toBeInTheDocument();
  });

  it('exibe erro caso a requisição de histórico falhe', async () => {
    const client = new FakeApiClient();
    const failingCostApi = {
      sheet: vi.fn(),
      preview: vi.fn(),
      apply: vi.fn(),
      history: () => Promise.reject(new Error('Erro de conexão com o banco')),
    };

    render(
      <ApiContext.Provider value={client}>
        <CostHistorySections supply={MOCK_SUPPLY} costApi={failingCostApi} />
      </ApiContext.Provider>,
    );

    expect(
      await screen.findByText(/Erro de conexão com o banco/),
    ).toBeInTheDocument();
  });
});
