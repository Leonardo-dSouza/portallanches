import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ClosingStatus, UserRole } from '../../api/types';
import { FakeAuth } from '../../test-support/FakeAuth';
import { NightKeys } from './NightKeys';

const back = () => screen.queryByRole('button', { name: 'Voltar para hoje' });

function renderKeys(options: {
  role?: UserRole;
  status?: ClosingStatus;
  isToday?: boolean;
}) {
  const { role = 'ADMIN', status = 'OPEN', isToday = true } = options;
  const onPickDate = vi.fn();
  const onRefresh = vi.fn();
  render(
    <FakeAuth role={role}>
      <NightKeys
        night={{ businessDate: '2026-09-22', status }}
        today="2026-09-22"
        {...{ isToday, onPickDate, onRefresh }}
      />
    </FakeAuth>,
  );
  return { onPickDate, onRefresh };
}

describe('NightKeys', () => {
  it('o admin vê data e situação numa tecla só e escolhe outra noite nela', async () => {
    const { onPickDate } = renderKeys({});
    await userEvent.click(
      screen.getByRole('button', {
        name: 'Data do caixa ter, 22/09 · Aberto',
      }),
    );
    await userEvent.click(screen.getByRole('button', { name: /^segunda, 21/ }));
    expect(onPickDate).toHaveBeenCalledWith('2026-09-21');
  });

  it('o caixa só lê a data: sem calendário', () => {
    renderKeys({ role: 'CAIXA', status: 'CLOSED' });
    expect(screen.getByText('ter, 22/09 · Fechado')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Data do caixa/ })).toBeNull();
  });

  it('"Voltar para hoje" só em outra noite, para o caixa também', async () => {
    const { onPickDate } = renderKeys({ role: 'CAIXA', isToday: false });
    await userEvent.click(back() as HTMLElement);
    expect(onPickDate).toHaveBeenCalledWith(null);
  });

  it('hoje não mostra "Voltar para hoje"; Atualizar é só o ícone', async () => {
    const { onRefresh } = renderKeys({});
    expect(back()).toBeNull();
    const refresh = screen.getByRole('button', { name: 'Atualizar' });
    expect(refresh).toHaveTextContent('');
    await userEvent.click(refresh);
    expect(onRefresh).toHaveBeenCalledOnce();
  });
});
