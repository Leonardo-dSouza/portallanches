import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ClosingStatus } from '../../api/types';
import { OtherNightBar } from './OtherNightBar';

const TEXT: [ClosingStatus, string][] = [
  ['OPEN', 'Você está vendo a noite de segunda, 21/09, ainda aberta.'],
  ['CLOSED', 'Você está vendo a noite de segunda, 21/09, já fechada.'],
];

describe('OtherNightBar', () => {
  it.each(TEXT)('%s: diz a noite e a situação', (status, text) => {
    const { container } = render(
      <OtherNightBar
        night={{ businessDate: '2026-09-21', status }}
        onBack={() => undefined}
      />,
    );
    expect(container.querySelector('p')).toHaveTextContent(text);
  });

  it('"Voltar para hoje" volta', async () => {
    const onBack = vi.fn();
    render(
      <OtherNightBar
        night={{ businessDate: '2026-09-21', status: 'OPEN' }}
        onBack={onBack}
      />,
    );
    await userEvent.click(
      screen.getByRole('button', { name: 'Voltar para hoje' }),
    );
    expect(onBack).toHaveBeenCalledOnce();
  });
});
