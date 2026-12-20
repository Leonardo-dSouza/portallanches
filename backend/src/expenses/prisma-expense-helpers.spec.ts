import type { Prisma } from '../generated/prisma/client.js';
import { parseNfcePage } from '../nfce/nfce-page-parser.js';
import { nfcePageHtml } from '../nfce/nfce-page.fixture.js';
import { COUPON_PAGE } from './discounted-coupon.fixture.js';
import { applyInvoiceChange, invoiceCreate } from './prisma-expense-helpers.js';

/** Transação que só guarda o que a nota mantida grava, na ordem. */
class FakeKeptInvoiceTx {
  readonly writes: { model: string; args: unknown }[] = [];

  readonly purchaseInvoice = {
    update: async (args: unknown) => {
      this.writes.push({ model: 'purchaseInvoice', args });
    },
  };

  readonly purchaseInvoiceItem = {
    updateMany: async (args: unknown) => {
      this.writes.push({ model: 'purchaseInvoiceItem', args });
    },
    // Nenhum item com lote: o recálculo do custo só lê.
    findMany: async () => [],
  };

  asTx(): Prisma.TransactionClient {
    return this as unknown as Prisma.TransactionClient;
  }
}

const couponInvoice = () => ({
  accessKey: 'chave',
  ...parseNfcePage(nfcePageHtml(COUPON_PAGE)),
});

describe('invoiceCreate (desconto por item, 2026-12-19)', () => {
  it('grava cada item com o desconto digitado e 0,00 nos outros', () => {
    const created = invoiceCreate({
      invoice: couponInvoice(),
      outsidePositions: [3],
      businessDiscount: '9.36',
      itemDiscounts: [{ position: 2, discount: '2.16' }],
    });
    const items = created.items?.create;
    const list = Array.isArray(items) ? items : [];
    expect(
      list.map((i) => [i.position, i.discount, i.outsideBusiness]),
    ).toEqual([
      [1, '0.00', false],
      [2, '2.16', false],
      [3, '0.00', true],
      [4, '0.00', false],
      [5, '0.00', false],
      [6, '0.00', false],
      [7, '0.00', false],
      [8, '0.00', false],
    ]);
    expect(created.businessDiscount).toBe('9.36');
  });
});

describe('applyInvoiceChange com a nota mantida', () => {
  it('troca o desconto da lanchonete e os descontos dos itens', async () => {
    const tx = new FakeKeptInvoiceTx();
    await applyInvoiceChange(tx.asTx(), 7, {
      kind: 'keep',
      itemDiscounts: [{ position: 2, discount: '2.16' }],
      businessDiscount: '2.16',
    });
    expect(tx.writes).toEqual([
      {
        model: 'purchaseInvoice',
        args: { where: { expenseId: 7 }, data: { businessDiscount: '2.16' } },
      },
      {
        model: 'purchaseInvoiceItem',
        args: {
          where: { invoice: { expenseId: 7 } },
          data: { discount: '0.00' },
        },
      },
      {
        model: 'purchaseInvoiceItem',
        args: {
          where: { invoice: { expenseId: 7 }, position: 2 },
          data: { discount: '2.16' },
        },
      },
    ]);
  });

  it('sem marcas nem descontos não grava nada', async () => {
    const tx = new FakeKeptInvoiceTx();
    await applyInvoiceChange(tx.asTx(), 7, { kind: 'keep' });
    expect(tx.writes).toEqual([]);
  });
});
