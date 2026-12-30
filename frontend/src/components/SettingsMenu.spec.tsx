import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FakeAuth } from '../test-support/FakeAuth';
import { click } from '../test-support/render-cashier';
import { SettingsMenu } from './SettingsMenu';

const settingsKey = () => screen.getByRole('button', { name: 'Configurações' });
const item = (name: string) => screen.queryByRole('button', { name });

function renderMenu(onLogout?: () => void) {
  render(
    <FakeAuth role="CAIXA" onLogout={onLogout}>
      <SettingsMenu />
      <p>resto da tela</p>
    </FakeAuth>,
  );
}

describe('SettingsMenu', () => {
  it('fechado, só mostra a tecla; aberto, mostra o Sair', async () => {
    renderMenu();
    expect(settingsKey()).toHaveAttribute('aria-expanded', 'false');
    expect(item('Sair')).toBeNull();
    await click('Configurações');
    expect(settingsKey()).toHaveAttribute('aria-expanded', 'true');
    expect(item('Sair')).toHaveAttribute('title', 'Sair (Fulano)');
  });

  it('Sair encerra a sessão', async () => {
    const onLogout = vi.fn();
    renderMenu(onLogout);
    await click('Configurações');
    await click('Sair');
    expect(onLogout).toHaveBeenCalledOnce();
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
