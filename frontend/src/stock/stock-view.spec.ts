import type { StockFlags, StockItem } from '../api/types';
import {
  adjustPreview,
  alertsOf,
  expiryLabel,
  formatLastMovement,
  formatNextExpiry,
  isCritical,
} from './stock-view';

const TODAY = '2026-09-25';
const NO_FLAGS: StockFlags = {
  expired: false,
  expiringSoon: false,
  belowMin: false,
  outOfStock: false,
  oversold: false,
};

const item = (overrides: Partial<StockItem>): StockItem => ({
  supplyId: 1,
  name: 'Leite condensado',
  sectionId: null,
  countUnit: 'un',
  minStock: '4',
  quantity: '2',
  lots: [],
  nextExpiry: null,
  lastMovement: null,
  oversold: null,
  flags: NO_FLAGS,
  ...overrides,
});

describe('expiryLabel', () => {
  it.each([
    ['2026-09-25', 'Vence hoje'],
    ['2026-09-26', 'Vence amanhã'],
    ['2026-09-30', 'Vence em 5 dias (30/09)'],
  ])('%s → %s', (date, label) => {
    expect(expiryLabel(date, TODAY)).toBe(label);
  });
});

describe('alertsOf', () => {
  it('lista do mais grave para o mais brando: Zerado, Conferir, Vencido, Vence em N dias, Abaixo do mínimo', () => {
    const alerts = alertsOf(
      item({
        quantity: '0',
        oversold: '2',
        nextExpiry: '2026-09-26',
        flags: {
          outOfStock: true,
          oversold: true,
          expired: false,
          expiringSoon: true,
          belowMin: true,
        },
      }),
      TODAY,
    );
    expect(alerts).toEqual([
      { label: 'Zerado', tone: 'danger' },
      { label: 'Conferir: vendeu 2 un além do estoque', tone: 'danger' },
      { label: 'Vence amanhã', tone: 'warning' },
      { label: 'Abaixo do mínimo (4 un)', tone: 'danger' },
    ]);
  });

  it('vencido mostra a data', () => {
    const alerts = alertsOf(
      item({ nextExpiry: '2026-09-20', flags: { ...NO_FLAGS, expired: true } }),
      TODAY,
    );
    expect(alerts).toEqual([{ label: 'Vencido em 20/09', tone: 'danger' }]);
  });

  it('sem alerta: lista vazia e não é crítico', () => {
    expect(alertsOf(item({}), TODAY)).toEqual([]);
    expect(isCritical(item({}))).toBe(false);
    expect(isCritical(item({ flags: { ...NO_FLAGS, outOfStock: true } }))).toBe(
      true,
    );
  });
});

describe('formatNextExpiry', () => {
  it('retorna traço quando não tem validade', () => {
    expect(formatNextExpiry(item({ nextExpiry: null }))).toBe('—');
  });

  it('mostra a data e a soma dos lotes naquela validade', () => {
    expect(
      formatNextExpiry(
        item({
          nextExpiry: '2026-12-05',
          countUnit: 'un',
          lots: [
            { id: 1, remaining: '4', expiresOn: '2026-12-05' },
            { id: 2, remaining: '2', expiresOn: '2026-12-05' },
            { id: 3, remaining: '10', expiresOn: '2026-12-20' },
          ],
        }),
      ),
    ).toBe('05/12 · 6 un');
  });
});

describe('formatLastMovement', () => {
  it('retorna traço quando nunca movimentou', () => {
    expect(formatLastMovement(item({ lastMovement: null }), TODAY)).toBe('—');
  });

  it('formata venda de hoje com horário de Brasília', () => {
    expect(
      formatLastMovement(
        item({
          lastMovement: {
            kind: 'SALE',
            quantity: '-1',
            at: '2026-09-26T01:10:00.000Z',
          },
        }),
        TODAY,
      ),
    ).toBe('vendeu 1 · hoje 22h10');
  });

  it('formata entrada de ontem', () => {
    expect(
      formatLastMovement(
        item({
          lastMovement: {
            kind: 'ENTRY',
            quantity: '48',
            at: '2026-09-24T15:00:00.000Z',
          },
        }),
        TODAY,
      ),
    ).toBe('entrou 48 · ontem');
  });

  it('formata ajuste anterior com antes → depois e dia/mês', () => {
    expect(
      formatLastMovement(
        item({
          quantity: '36',
          lastMovement: {
            kind: 'COUNT',
            quantity: '-4',
            at: '2026-09-20T18:00:00.000Z',
          },
        }),
        TODAY,
      ),
    ).toBe('ajuste 40 → 36 · 20/09');
  });
});

describe('adjustPreview', () => {
  it('mostra o saldo antes, depois e a diferença', () => {
    expect(adjustPreview('40', '36')).toBe('No sistema 40 → 36 (−4)');
    expect(adjustPreview('40', '44')).toBe('No sistema 40 → 44 (+4)');
    expect(adjustPreview('40', '40')).toBe(
      'No sistema 40 → 40 (sem diferença)',
    );
  });
});
