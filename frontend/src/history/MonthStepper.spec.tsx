import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { MonthStepper } from './MonthStepper';

function show(month: string, current = '2026-12') {
  const onChange = vi.fn();
  render(<MonthStepper month={month} current={current} onChange={onChange} />);
  return { onChange, user: userEvent.setup() };
}

describe('MonthStepper', () => {
  it('mostra o mês e volta um com ‹', async () => {
    const { onChange, user } = show('2026-12');

    expect(screen.getByText('Dez 2026')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Mês anterior' }));

    expect(onChange).toHaveBeenCalledWith('2026-11');
  });

  it('› desligado no mês atual', () => {
    show('2026-12');

    expect(screen.getByRole('button', { name: 'Próximo mês' })).toBeDisabled();
  });

  it('› avança quando o mês é anterior ao atual', async () => {
    const { onChange, user } = show('2026-10');

    await user.click(screen.getByRole('button', { name: 'Próximo mês' }));

    expect(onChange).toHaveBeenCalledWith('2026-11');
  });
});
