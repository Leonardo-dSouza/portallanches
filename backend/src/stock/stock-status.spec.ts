import { buildStockItem, type SupplySnapshot } from './stock-status.js';

const TODAY = '2026-09-25';

const snapshot = (overrides: Partial<SupplySnapshot>): SupplySnapshot => ({
  supplyId: 1,
  name: 'Refrigerante iT Laranja 2L',
  sectionId: 3,
  countUnit: 'un',
  minStock: null,
  lots: [],
  lastMovement: null,
  oversoldMilli: 0,
  ...overrides,
});

const lot = (id: number, remainingMilli: number, expiresOn: string | null) => ({
  id,
  remainingMilli,
  expiresOn,
});

describe('buildStockItem', () => {
  it('soma os lotes com saldo e mostra a validade mais próxima', () => {
    const item = buildStockItem(
      snapshot({
        lots: [
          lot(2, 6000, '2026-10-15'),
          lot(1, 2500, '2026-10-20'),
          lot(3, 0, '2026-09-01'),
        ],
      }),
      TODAY,
    );
    expect(item).toMatchObject({
      quantity: '8.5',
      nextExpiry: '2026-10-15',
      lots: [
        { id: 2, remaining: '6', expiresOn: '2026-10-15' },
        { id: 1, remaining: '2.5', expiresOn: '2026-10-20' },
      ],
    });
  });

  it('marca outOfStock quando o saldo é zero e limpa quando há saldo', () => {
    expect(buildStockItem(snapshot({ lots: [] }), TODAY).flags.outOfStock).toBe(
      true,
    );
    expect(
      buildStockItem(snapshot({ lots: [lot(1, 0, null)] }), TODAY).flags
        .outOfStock,
    ).toBe(true);
    expect(
      buildStockItem(snapshot({ lots: [lot(1, 1000, null)] }), TODAY).flags
        .outOfStock,
    ).toBe(false);
  });

  it('repassa lastMovement e não inclui campos antigos de contagem diária ou cardápio', () => {
    const lastMovement = {
      kind: 'SALE' as const,
      quantity: '-1',
      at: '2026-09-25T22:10:00.000Z',
    };
    const item = buildStockItem(snapshot({ lastMovement }), TODAY);
    expect(item.lastMovement).toEqual(lastMovement);
    expect('dailyCount' in item).toBe(false);
    expect('lastCount' in item).toBe(false);
    expect('soldInMenu' in item).toBe(false);
    expect('needsPurchase' in item.flags).toBe(false);
    expect('countDue' in item.flags).toBe(false);
  });

  it.each([
    ['2026-09-24', { expired: true, expiringSoon: false }],
    ['2026-09-25', { expired: false, expiringSoon: true }],
    ['2026-10-02', { expired: false, expiringSoon: true }],
    ['2026-10-03', { expired: false, expiringSoon: false }],
  ])('validade %s → %j', (expiresOn, flags) => {
    const item = buildStockItem(
      snapshot({ lots: [lot(1, 1000, expiresOn)] }),
      TODAY,
    );
    expect(item.flags).toMatchObject(flags);
  });

  it('abaixo do mínimo compara na unidade de contagem, inclusive sem lotes', () => {
    const lots = [lot(1, 3000, null)];
    expect(
      buildStockItem(snapshot({ lots, minStock: '4' }), TODAY).flags.belowMin,
    ).toBe(true);
    expect(
      buildStockItem(snapshot({ lots, minStock: '3' }), TODAY).flags.belowMin,
    ).toBe(false);
    expect(
      buildStockItem(snapshot({ minStock: '1' }), TODAY).flags.belowMin,
    ).toBe(true);
    expect(buildStockItem(snapshot({ lots }), TODAY).flags.belowMin).toBe(
      false,
    );
  });

  it('lote sem validade não gera alerta de validade', () => {
    const item = buildStockItem(
      snapshot({ lots: [lot(1, 1000, null)] }),
      TODAY,
    );
    expect(item).toMatchObject({
      nextExpiry: null,
      flags: { expired: false, expiringSoon: false },
    });
  });

  it('repassa a seção do insumo', () => {
    expect(buildStockItem(snapshot({}), TODAY).sectionId).toBe(3);
  });
});

describe('venda além do estoque', () => {
  it('marca "Conferir" com o que foi vendido além do saldo', () => {
    const item = buildStockItem(snapshot({ oversoldMilli: 3000 }), TODAY);
    expect(item.oversold).toBe('3');
    expect(item.flags.oversold).toBe(true);
  });

  it('sem venda além do saldo não marca nada', () => {
    const item = buildStockItem(snapshot({}), TODAY);
    expect(item.oversold).toBeNull();
    expect(item.flags.oversold).toBe(false);
  });
});
