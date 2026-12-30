import { LastPaidPrices } from './last-paid-prices.js';
import type { SupplyPriceRow } from './purchase-records.js';

const purchase = (issuedAt: string, paidPerUnit: string): SupplyPriceRow => ({
  source: 'invoice',
  invoiceId: 1,
  issuedAt,
  vendorName: 'Mercado',
  productName: 'Heineken',
  description: 'CERV HEINEKEN',
  quantity: '1',
  unit: 'CX',
  unitPrice: '65.88',
  label: null,
  baseQuantity: '12',
  paidPerUnit,
  grossPerUnit: null,
  basePerUnit: null,
  diffPercent: null,
  above: false,
});

/** Compras por insumo, a mais nova primeiro, como o repositório; anota o que foi lido. */
class FakeSupplyPurchases {
  readonly read: number[] = [];
  private readonly rows = new Map([
    [
      20,
      [
        purchase('2026-12-18T12:00:00.000Z', '5.49'),
        purchase('2026-11-02T12:00:00.000Z', '4.99'),
      ],
    ],
  ]);

  async listSupplyPrices(supplyId: number): Promise<SupplyPriceRow[]> {
    this.read.push(supplyId);
    return this.rows.get(supplyId) ?? [];
  }
}

describe('LastPaidPrices', () => {
  it('devolve a compra mais nova e deixa de fora o insumo sem compra', async () => {
    const paid = await new LastPaidPrices(new FakeSupplyPurchases()).lastPaid([
      20, 21,
    ]);
    expect([...paid]).toEqual([
      [20, { paidPerUnit: '5.49', purchasedAt: '2026-12-18T12:00:00.000Z' }],
    ]);
  });

  it('lê só os insumos pedidos, cada um uma vez', async () => {
    const purchases = new FakeSupplyPurchases();
    await new LastPaidPrices(purchases).lastPaid([20, 20]);
    expect(purchases.read).toEqual([20]);
  });
});
