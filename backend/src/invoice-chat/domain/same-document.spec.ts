import { sampleInvoice, sampleReceipt } from '../invoice-chat-fakes.fixture.js';
import { isSameDocument } from './same-document.js';

describe('isSameDocument', () => {
  const [first, ...rest] = sampleReceipt().items;

  it('nota: vale a chave', () => {
    const other = sampleInvoice({ accessKey: '3'.repeat(44) });
    expect(isSameDocument(sampleInvoice(), sampleInvoice())).toBe(true);
    expect(isSameDocument(sampleInvoice(), other)).toBe(false);
    expect(isSameDocument(sampleInvoice(), sampleReceipt())).toBe(false);
  });

  it('cupom lido de novo com outra descrição é o mesmo', () => {
    const items = [{ ...first, description: 'BACON FAT' }, ...rest];
    expect(isSameDocument(sampleReceipt(), sampleReceipt({ items }))).toBe(
      true,
    );
  });

  it.each([
    ['loja', { issuerCnpj: '99888777000166' }],
    ['dia', { issuedAt: new Date('2026-01-02T15:00:00Z') }],
    ['valor', { amountDue: '1.00' }],
    ['linha', { items: [{ ...first, quantity: '9' }, ...rest] }],
  ])('cupom com outro %s é outra compra', (_field, change) => {
    expect(isSameDocument(sampleReceipt(), sampleReceipt(change))).toBe(false);
  });
});
