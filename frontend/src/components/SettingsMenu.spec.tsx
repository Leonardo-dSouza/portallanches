import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { CashLayoutProvider } from '../cash-layout/CashLayoutProvider';
import { FakeAuth } from '../test-support/FakeAuth';
import { click } from '../test-support/render-cashier';
import { SettingsMenu } from './SettingsMenu';

const settingsKey = () => screen.getByRole('button', { name: 'Configurações' });
const item = (name: string) => screen.queryByRole('button', { name });

function renderMenu(route = '/caixa', onLogout?: () => void) {
  render(
    <MemoryRouter initialEntries={[route]}>
      <FakeAuth role="CAIXA" onLogout={onLogout}>
        <CashLayoutProvider>
          <SettingsMenu />
          <p>resto da tela</p>
        </CashLayoutProvider>
      </FakeAuth>
    </MemoryRouter>,
  );
}

beforeEach(() => localStorage.clear());

describe('SettingsMenu', () => {
  it('fechado, só mostra a tecla; aberto, mostra o layout e o Sair', async () => {
    renderMenu();
    expect(settingsKey()).toHaveAttribute('aria-expanded', 'false');
    expect(item('Sair')).toBeNull();
    expect(item('Layout novo')).toBeNull();
    await click('Configurações');
    expect(settingsKey()).toHaveAttribute('aria-expanded', 'true');
    expect(item('Layout novo')).toBeInTheDocument();
    expect(item('Sair')).toHaveAttribute('title', 'Sair (Fulano)');
  });

  it('fora do Caixa fica só o Sair', async () => {
    renderMenu('/estoque');
    await click('Configurações');
    expect(item('Layout novo')).toBeNull();
    expect(item('Sair')).toBeInTheDocument();
  });

  it('Sair encerra a sessão', async () => {
    const onLogout = vi.fn();
    renderMenu('/caixa', onLogout);
    await click('Configurações');
    await click('Sair');
    expect(onLogout).toHaveBeenCalledOnce();
  });

  it('trocar de layout fecha o menu', async () => {
    renderMenu();
    await click('Configurações');
    await click('Layout novo');
    expect(item('Sair')).toBeNull();
    await click('Configurações');
    expect(item('Layout antigo')).toBeInTheDocument();
  });

  it('Esc fecha e devolve o foco à tecla; clicar fora só fecha', async () => {
    renderMenu();
    await click('Configurações');
    await userEvent.tab();
    await userEvent.keyboard('{Escape}');
    expect(item('Sair')).toBeNull();
    expect(settingsKey()).toHaveFocus();
    await click('Configurações');
    await userEvent.click(screen.getByText('resto da tela'));
    expect(item('Sair')).toBeNull();
    expect(settingsKey()).not.toHaveFocus();
  });
});
