import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { PeriodPicker } from './PeriodPicker';
import { usePeriodChoice } from './use-period-choice';

/** O seletor ligado ao estado de verdade, mostrando o período que a tela buscaria. */
function PickerWithRange({ now }: { now: Date }) {
  const period = usePeriodChoice(now, null);
  return (
    <>
      <PeriodPicker
        choice={period.choice}
        custom={period.custom}
        month={period.month}
        currentMonth={period.currentMonth}
        today="2026-12-21"
        problem={period.problem}
        onChoice={period.setChoice}
        onCustom={period.setCustom}
        onMonth={period.setMonth}
      />
      <output>
        {period.range ? `${period.range.from}..${period.range.to}` : 'inválido'}
      </output>
    </>
  );
}

function show(now = new Date(2026, 11, 21)) {
  render(<PickerWithRange now={now} />);
  return userEvent.setup();
}

const range = () => screen.getByRole('status');

describe('PeriodPicker: "Mês" com setas', () => {
  it('"Mês" abre no mês atual', async () => {
    const user = show();

    await user.click(screen.getByLabelText('Mês'));

    expect(screen.getByText('Dez 2026')).toBeInTheDocument();
    expect(range()).toHaveTextContent('2026-12-01..2026-12-31');
    expect(screen.getByRole('button', { name: 'Próximo mês' })).toBeDisabled();
  });

  it('‹ duas vezes: outubro inteiro', async () => {
    const user = show();
    await user.click(screen.getByLabelText('Mês'));

    await user.click(screen.getByRole('button', { name: 'Mês anterior' }));
    await user.click(screen.getByRole('button', { name: 'Mês anterior' }));

    expect(screen.getByText('Out 2026')).toBeInTheDocument();
    expect(range()).toHaveTextContent('2026-10-01..2026-10-31');
  });

  it('virada de ano: janeiro ‹ vira dezembro do ano anterior', async () => {
    const user = show(new Date(2027, 0, 5));
    await user.click(screen.getByLabelText('Mês'));

    await user.click(screen.getByRole('button', { name: 'Mês anterior' }));

    expect(screen.getByText('Dez 2026')).toBeInTheDocument();
    expect(range()).toHaveTextContent('2026-12-01..2026-12-31');
  });

  it('sair e voltar para "Mês" abre de novo no mês atual', async () => {
    const user = show();
    await user.click(screen.getByLabelText('Mês'));
    await user.click(screen.getByRole('button', { name: 'Mês anterior' }));

    await user.click(screen.getByLabelText('Esta semana'));
    await user.click(screen.getByLabelText('Mês'));

    expect(screen.getByText('Dez 2026')).toBeInTheDocument();
  });
});
