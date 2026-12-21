import { describe, expect, it } from 'vitest';
import { fallbackCardText } from './card-text';

describe('fallbackCardText', () => {
  it('cabeçalho do período e uma linha por item com os textos e números', () => {
    const text = fallbackCardText({
      kind: 'novo',
      period: {
        from: '2026-11-01',
        to: '2026-11-30',
        label: 'novembro',
        clamped: false,
      },
      rows: [
        { id: 3, name: 'Coca', quantity: 5, revenue: '30.00', active: true },
        { supplyName: 'Pão', total: 12 },
      ],
    });

    expect(text).toBe('novembro (01/11 a 30/11)\nCoca — 5 — 30.00\nPão — 12');
  });

  it('sem período nem linhas: o nome do tipo de cartão', () => {
    expect(fallbackCardText({ kind: 'novo' })).toBe('Cartão "novo"');
  });
});
