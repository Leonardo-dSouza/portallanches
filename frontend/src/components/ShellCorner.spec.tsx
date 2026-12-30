import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { UserRole } from '../api/types';
import { writeCashLayout } from '../cash-layout/cash-layout-choice';
import { CashLayoutProvider } from '../cash-layout/CashLayoutProvider';
import { FakeAuth } from '../test-support/FakeAuth';
import { click } from '../test-support/render-cashier';
import { ShellCorner } from './ShellCorner';

function renderCorner(role: UserRole, target: 'caixa' | 'estoque') {
  render(
    <MemoryRouter>
      <FakeAuth role={role}>
        <CashLayoutProvider>
          <ShellCorner target={target} />
        </CashLayoutProvider>
      </FakeAuth>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  localStorage.clear();
  writeCashLayout(localStorage, 'board');
});

describe('ShellCorner', () => {
  it.each([
    ['estoque', 'Estoque', '/estoque'],
    ['caixa', 'Caixa', '/caixa'],
  ] as const)('%s: a tecla leva à outra tela', (target, name, href) => {
    renderCorner('CAIXA', target);
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getByRole('link', { name })).toHaveAttribute('href', href);
  });

  it('a engrenagem diz quem está logado e tem o Sair', async () => {
    renderCorner('CAIXA', 'estoque');
    await click('Configurações');
    expect(screen.getByText('Fulano · Caixa')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sair' })).toBeInTheDocument();
  });

  it('o admin não tem o canto: a barra de cima dele fica', () => {
    renderCorner('ADMIN', 'estoque');
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('no layout antigo o canto não aparece', () => {
    writeCashLayout(localStorage, 'classic');
    renderCorner('CAIXA', 'caixa');
    expect(screen.queryByRole('link')).toBeNull();
  });
});
