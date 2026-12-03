import { describe, expect, it } from 'vitest';
import { createDefaultCostSheet } from '../test-support/fake-cost-routes';
import { activeChoiceOf } from './supply-cost-values';

describe('activeChoiceOf', () => {
  const acem = createDefaultCostSheet().snapshot.supplies[0];

  it('a escolhida agora vence o rascunho e o gravado', () => {
    const picked = { label: 'peça', quantity: '5' };
    expect(
      activeChoiceOf(picked, { baseLabel: 'kg', baseQuantity: '1' }, acem),
    ).toEqual(picked);
  });

  it('sem escolha, vale a do rascunho; sem rascunho, a gravada', () => {
    expect(
      activeChoiceOf(
        undefined,
        { baseLabel: 'caixa', baseQuantity: '10' },
        acem,
      ),
    ).toEqual({ label: 'caixa', quantity: '10' });
    expect(activeChoiceOf(undefined, undefined, acem)).toEqual({
      label: 'kg',
      quantity: '1',
    });
  });
});
