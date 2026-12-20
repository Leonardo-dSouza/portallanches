import { render, screen, within } from '@testing-library/react';
import { COUPON_ITEMS } from '../test-support/invoice-fixture';
import { InvoiceItemsTable } from './InvoiceItemsTable';

const rowOf = (description: string): HTMLElement => {
  const row = screen.getByText(description).closest('tr');
  if (!row) throw new Error(`Linha ${description} não encontrada`);
  return row;
};

describe('InvoiceItemsTable com desconto por item (2026-12-19)', () => {
  it('item com desconto mostra unitário e total cheios riscados, o pago e a etiqueta', () => {
    render(<InvoiceItemsTable items={COUPON_ITEMS} outside={new Set()} />);
    const coca = within(rowOf('REF PET 1L COLA'));

    expect(
      coca.getByLabelText('R$ 6,79, sem desconto R$ 7,15'),
    ).toBeInTheDocument();
    expect(
      coca.getByLabelText('R$ 40,74, sem desconto R$ 42,90'),
    ).toBeInTheDocument();
    expect(coca.getByText('desconto − 2,16 (5,03%)')).toBeInTheDocument();
  });

  it('item sem desconto fica como antes, sem riscado nem etiqueta', () => {
    render(<InvoiceItemsTable items={COUPON_ITEMS} outside={new Set()} />);
    const granola = rowOf('GRANOLA TRADICIONAL 1KG');

    expect(granola.querySelector('s')).toBeNull();
    expect(within(granola).queryByText(/desconto/)).toBeNull();
    expect(within(granola).getAllByText('25,90')).toHaveLength(2);
  });
});
