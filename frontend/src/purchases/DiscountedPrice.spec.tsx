import { render, screen } from '@testing-library/react';
import { formatAmount, formatMoney } from '../api/money';
import { DiscountedPrice } from './DiscountedPrice';

describe('DiscountedPrice', () => {
  it('com desconto mostra o cheio riscado e o pago ao lado', () => {
    const { container } = render(
      <DiscountedPrice paid="6.79" gross="7.15" format={formatAmount} />,
    );
    expect(container.querySelector('s.price-gross')?.textContent).toBe('7,15');
    expect(container.textContent).toBe('7,15 6,79');
    expect(
      screen.getByLabelText('R$ 6,79, sem desconto R$ 7,15'),
    ).toBeInTheDocument();
  });

  it('sem desconto mostra só o pago, sem riscado', () => {
    const { container } = render(
      <DiscountedPrice paid="25.90" gross={null} format={formatAmount} />,
    );
    expect(container.querySelector('s')).toBeNull();
    expect(container.textContent).toBe('25,90');
  });

  it('formato que já traz o R$ não repete o R$ na leitura', () => {
    render(<DiscountedPrice paid="6.79" gross="7.15" format={formatMoney} />);
    expect(
      screen.getByLabelText('R$ 6,79, sem desconto R$ 7,15'),
    ).toBeInTheDocument();
  });
});
