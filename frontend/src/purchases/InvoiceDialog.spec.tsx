import { render, screen, within } from '@testing-library/react';
import type { InvoiceItem, InvoiceView } from '../api/invoice-types';
import { InvoiceDialog } from './InvoiceDialog';

function item(
  position: number,
  description: string,
  outside: boolean,
): InvoiceItem {
  return {
    position,
    code: String(4700 + position),
    description,
    quantity: '1',
    unit: 'UN',
    unitPrice: '10.00',
    total: '10.00',
    outsideBusiness: outside,
    link: null,
    alert: null,
  };
}

function invoiceWith(items: InvoiceItem[]): InvoiceView {
  return {
    accessKey: '35261100000000000000650010000959971000000000',
    vendorName: 'Exemplo',
    legalName: 'EXEMPLO COMERCIO LTDA',
    issuerCnpj: '00000000000191',
    number: 95997,
    series: 404,
    issuedAt: '2026-11-27T22:34:00.000Z',
    itemsTotal: '30.00',
    discount: '0.00',
    amountDue: '30.00',
    paymentLabel: 'Outros',
    items,
    expenseAmount: null,
  };
}

describe('InvoiceDialog: cabeçalho e blocos (2026-12-02)', () => {
  it('mostra nº, emissão e pagamento numa linha, com a razão social e o CNPJ embaixo', () => {
    render(
      <InvoiceDialog
        invoice={invoiceWith([item(1, 'REF GUARANITA 600ML', false)])}
        error={null}
        onClose={() => {}}
      />,
    );
    expect(
      screen.getByText(/^nº 95997, série 404 · .+ · Outros$/),
    ).toBeInTheDocument();
    expect(
      screen.getByText('EXEMPLO COMERCIO LTDA · CNPJ 00.000.000/0001-91'),
    ).toBeInTheDocument();
  });

  it('cupom sem nota fiscal: sem número, sem hora e sem o link da SEFAZ', () => {
    const invoice = {
      ...invoiceWith([item(1, 'REF GUARANITA 600ML', false)]),
      accessKey: null,
      number: null,
      series: null,
    };
    render(<InvoiceDialog invoice={invoice} error={null} onClose={() => {}} />);
    expect(
      screen.getByText('Cupom sem nota fiscal · 27/11/2026 · Outros'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /SEFAZ/ })).toBeNull();
  });

  it('sem item de fora, a nota é um bloco só, sem títulos', () => {
    render(
      <InvoiceDialog
        invoice={invoiceWith([item(1, 'REF GUARANITA 600ML', false)])}
        error={null}
        onClose={() => {}}
      />,
    );
    expect(screen.queryByText(/Da lanchonete ·/)).toBeNull();
    expect(screen.queryByText(/Fora \(compra de casa\)/)).toBeNull();
  });

  it('com item de fora, separa "Da lanchonete" e "Fora (compra de casa)"', () => {
    render(
      <InvoiceDialog
        invoice={invoiceWith([
          item(1, 'REF GUARANITA 600ML', false),
          item(2, 'PIZZA SEARA 440G', true),
          item(3, 'OVOS BRANCOS C/20', false),
        ])}
        error={null}
        onClose={() => {}}
      />,
    );
    const [business, outside] = screen
      .getAllByRole('rowgroup')
      .filter((group) => group.tagName === 'TBODY');
    expect(
      within(business).getByText('Da lanchonete · 2 itens'),
    ).toBeInTheDocument();
    expect(within(business).getByText('OVOS BRANCOS C/20')).toBeInTheDocument();
    expect(
      within(outside).getByText('Fora (compra de casa) · 1 item'),
    ).toBeInTheDocument();
    expect(within(outside).getByText('PIZZA SEARA 440G')).toBeInTheDocument();
  });
});
