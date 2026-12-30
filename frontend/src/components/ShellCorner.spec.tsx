import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { UserRole } from '../api/types';
import { FakeAuth } from '../test-support/FakeAuth';
import { click } from '../test-support/render-cashier';
import { ShellCorner } from './ShellCorner';

const links = () =>
  screen.getAllByRole('link').map((link) => link.getAttribute('href'));

async function openCorner(role: UserRole) {
  render(
    <MemoryRouter>
      <FakeAuth role={role}>
        <ShellCorner />
      </FakeAuth>
    </MemoryRouter>,
  );
  expect(links()).toEqual(['/estoque']);
  await click('Configurações');
}

describe('ShellCorner', () => {
  it('o caixa tem o Estoque à vista e, no menu, só quem está logado e o Sair', async () => {
    await openCorner('CAIXA');
    expect(links()).toEqual(['/estoque']);
    expect(screen.getByText('Fulano · Caixa')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sair' })).toBeInTheDocument();
  });

  it('o admin tem as telas dele no menu', async () => {
    await openCorner('ADMIN');
    expect(links()).toEqual([
      '/estoque',
      '/analise',
      '/compras',
      '/custos',
      '/cadastros',
      '/assistente',
    ]);
    expect(screen.getByText('Fulano · Administrador')).toBeInTheDocument();
  });
});
