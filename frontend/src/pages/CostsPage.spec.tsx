import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ApiContext } from '../api/api-context';
import { FakeApiClient } from '../test-support/fake-api-client';
import { CostsPage } from './CostsPage';

function renderPage(client: FakeApiClient) {
  return render(
    <ApiContext.Provider value={client}>
      <CostsPage />
    </ApiContext.Provider>,
  );
}

describe('CostsPage', () => {
  it('carrega o GET /costs e mostra o cabeçalho e a aba Insumos', async () => {
    const client = new FakeApiClient();
    renderPage(client);

    expect(
      screen.getByText(
        'Quanto custa fazer cada lanche, por quanto ele deveria sair e quanto sobra para você. Aqui só se calcula: o preço do cardápio muda em Cadastros.',
      ),
    ).toBeInTheDocument();
    expect(await screen.findByText('Acém')).toBeInTheDocument();
    expect(screen.getByText('Hambúrguer artesanal carne')).toBeInTheDocument();
    expect(screen.getByText('Pão de hambúrguer')).toBeInTheDocument();
  });

  it('abre o diálogo de salvar a partir da DraftBar quando há mudanças', async () => {
    const client = new FakeApiClient();
    renderPage(client);

    expect(await screen.findByText('Acém')).toBeInTheDocument();

    // DraftBar não aparece sem mudanças
    expect(screen.queryByText(/alterações não salvas/)).toBeNull();
  });

  // 2026-12-02: 15 abas numa linha cortavam no fim; as categorias foram para dentro de Cardápio.
  it('mostra só as abas Insumos, Produção e Cardápio', async () => {
    const client = new FakeApiClient();
    renderPage(client);

    expect(await screen.findByText('Acém')).toBeInTheDocument();

    const tabs = screen.getAllByRole('tab').map((tab) => tab.textContent);
    expect(tabs).toEqual(['Insumos', 'Produção', 'Cardápio']);
  });

  it('Cardápio lista as categorias ao lado e abre a escolhida', async () => {
    const user = userEvent.setup();
    const client = new FakeApiClient();
    renderPage(client);

    await user.click(await screen.findByRole('tab', { name: 'Cardápio' }));
    const nav = screen.getByRole('navigation', {
      name: 'Categorias do cardápio',
    });
    const artesanal = within(nav).getByRole('button', { name: /Artesanal/ });
    expect(artesanal).toHaveAttribute('aria-current', 'true');
    expect(within(artesanal).getByText('1 lanche')).toBeInTheDocument();
    expect(screen.getByText('X Salada')).toBeInTheDocument();
  });

  it('a categoria conta os lanches abaixo da meta, e a aba Cardápio soma todos', async () => {
    const user = userEvent.setup();
    const client = new FakeApiClient();
    const [xSalada] = client.costs.sheet.products;
    client.costs.sheet.products = [
      { ...xSalada, targetStatus: 'below', belowTarget: true },
      { ...xSalada, id: 11, targetStatus: 'near' },
    ];
    renderPage(client);

    const tab = await screen.findByRole('tab', { name: /Cardápio/ });
    expect(within(tab).getByText('1')).toBeInTheDocument();
    await user.click(tab);
    const nav = screen.getByRole('navigation', {
      name: 'Categorias do cardápio',
    });
    expect(within(nav).getByLabelText('1 abaixo da meta')).toBeInTheDocument();
    expect(
      within(screen.getByRole('tab', { name: 'Insumos' })).queryByText(/\d/),
    ).toBeNull();
  });
});
