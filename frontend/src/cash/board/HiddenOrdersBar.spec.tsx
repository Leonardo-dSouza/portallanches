import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HiddenOrdersBar } from './HiddenOrdersBar';

const HIDDEN = { above: 2, below: 1, lateAbove: 1 };
const noop = () => undefined;

describe('HiddenOrdersBar', () => {
  it('"↑ 2 pedidos acima, 1 atrasado" vermelha; o clique rola', async () => {
    let clicks = 0;
    render(
      <HiddenOrdersBar
        side="above"
        hidden={HIDDEN}
        onReveal={() => (clicks += 1)}
      />,
    );
    const bar = screen.getByRole('button', {
      name: '↑ 2 pedidos acima, 1 atrasado',
    });
    expect(bar).toHaveAttribute('data-late', 'true');
    await userEvent.click(bar);
    expect(clicks).toBe(1);
  });

  it('sem atrasado, neutra', () => {
    const hidden = { above: 1, below: 0, lateAbove: 0 };
    render(<HiddenOrdersBar side="above" hidden={hidden} onReveal={noop} />);
    const bar = screen.getByRole('button', { name: '↑ 1 pedido acima' });
    expect(bar).not.toHaveAttribute('data-late');
  });

  it('"↓ mais 1 pedido", e nada quando não há escondido', () => {
    const { rerender } = render(
      <HiddenOrdersBar side="below" hidden={HIDDEN} onReveal={noop} />,
    );
    expect(
      screen.getByRole('button', { name: '↓ mais 1 pedido' }),
    ).toBeInTheDocument();
    const none = { above: 0, below: 0, lateAbove: 0 };
    rerender(<HiddenOrdersBar side="below" hidden={none} onReveal={noop} />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
