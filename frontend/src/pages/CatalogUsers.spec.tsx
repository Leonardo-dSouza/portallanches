import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiContext } from '../api/api-context';
import type { UserSummary } from '../api/password-api';
import { FakeApiClient } from '../test-support/fake-api-client';
import { FakeAuth } from '../test-support/FakeAuth';
import { CatalogPage } from './CatalogPage';

const ANA: UserSummary = {
  id: 3,
  name: 'Ana',
  username: 'ana',
  role: 'ADMIN',
  superAdmin: false,
  active: true,
};

/** A sessão de teste é sempre a do usuário 1; `superAdmin` diz se ele é o super. */
async function renderUsersTab(superAdmin = true) {
  const api = new FakeApiClient();
  api.role = 'ADMIN';
  api.users = [{ ...api.users[0], superAdmin }, api.users[1], { ...ANA }];
  render(
    <ApiContext.Provider value={api}>
      <FakeAuth role="ADMIN">
        <CatalogPage />
      </FakeAuth>
    </ApiContext.Provider>,
  );
  await userEvent.click(
    await screen.findByRole('tab', { name: 'Comanda e ajustes' }),
  );
  await userEvent.click(screen.getByRole('tab', { name: 'Usuários' }));
  await screen.findByRole('cell', { name: 'ana' });
  return api;
}

const rowOf = (login: string) =>
  screen.getByRole('cell', { name: login }).closest('tr') as HTMLElement;

const fill = (label: string | RegExp, text: string) =>
  userEvent.type(screen.getByLabelText(label), text);

describe('CatalogPage: aba Usuários (2026-12-22)', () => {
  it('o super admin cria um admin, com a senha digitada duas vezes', async () => {
    const api = await renderUsersTab();
    await userEvent.click(screen.getByRole('button', { name: 'Novo usuário' }));
    await fill('Nome', 'Caio');
    await fill(/^Login/, 'Caio');
    await fill('Senha nova (10 ou mais caracteres)', 'cebola-roxa-77');
    await fill('Repita a senha nova', 'cebola-roxa-77');
    await userEvent.click(
      screen.getByRole('button', { name: 'Criar usuário' }),
    );

    expect(await screen.findByText('Usuário criado.')).toBeVisible();
    expect(await screen.findByRole('cell', { name: 'caio' })).toBeVisible();
    expect(api.calls).toContainEqual({
      method: 'POST',
      path: '/users',
      body: {
        name: 'Caio',
        username: 'caio',
        password: 'cebola-roxa-77',
        role: 'ADMIN',
      },
    });
  });

  it('o super admin troca a senha de um admin', async () => {
    const api = await renderUsersTab();
    await userEvent.click(
      screen.getByRole('button', { name: 'Trocar a senha de Ana' }),
    );
    await fill('Senha nova (10 ou mais caracteres)', 'cebola-roxa-88');
    await fill('Repita a senha nova', 'cebola-roxa-88');
    await userEvent.click(
      screen.getByRole('button', { name: 'Trocar a senha' }),
    );

    expect(await screen.findByText(/Senha de Ana trocada/)).toBeVisible();
    expect(api.calls).toContainEqual({
      method: 'POST',
      path: '/users/3/password',
      body: { newPassword: 'cebola-roxa-88' },
    });
  });

  it('desativa um admin sem mudar o perfil', async () => {
    const api = await renderUsersTab();
    await userEvent.click(
      within(rowOf('ana')).getByRole('button', { name: /Desativar/ }),
    );

    await vi.waitFor(() =>
      expect(api.calls).toContainEqual({
        method: 'PUT',
        path: '/users/3',
        body: { name: 'Ana', role: 'ADMIN', active: false },
      }),
    );
  });

  it('admin comum: vê os outros admins sem ações e só cria caixa', async () => {
    await renderUsersTab(false);

    expect(within(rowOf('ana')).queryAllByRole('button')).toEqual([]);
    expect(within(rowOf('caixa')).getAllByRole('button')).not.toEqual([]);
    await userEvent.click(screen.getByRole('button', { name: 'Novo usuário' }));
    const role = screen.getByLabelText('Perfil');
    expect(
      within(role)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Caixa']);
  });
});
