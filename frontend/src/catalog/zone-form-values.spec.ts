import { describe, expect, it } from 'vitest';
import type { DeliveryZone } from '../api/types';
import { parseZoneText, zoneTextOf, zoneUpdateOf } from './zone-form-values';

const CENTRO: DeliveryZone = {
  id: 3,
  neighborhood: 'Centro',
  neighborhoodKey: 'centro',
  fee: '5.00',
  active: true,
  requiresDeliveryCode: false,
};

describe('zone-form-values', () => {
  it('o bairro gravado vira texto do campo e o corpo do PUT', () => {
    expect(zoneTextOf(CENTRO)).toEqual({ name: 'Centro', fee: '5,00' });
    expect(zoneUpdateOf(CENTRO)).toEqual({
      neighborhood: 'Centro',
      fee: '5.00',
      active: true,
      requiresDeliveryCode: false,
    });
  });

  it('nome e taxa digitados no formato de gravação', () => {
    expect(parseZoneText({ name: ' Vila Nova ', fee: '6,5' })).toEqual({
      ok: true,
      value: { neighborhood: 'Vila Nova', fee: '6.50' },
    });
  });

  it('avisa o nome antes da taxa', () => {
    const both = parseZoneText({ name: '', fee: 'x' });
    expect(!both.ok && both.error).toMatch(/nome do bairro/);
    const fee = parseZoneText({ name: 'Centro', fee: 'x' });
    expect(fee.ok).toBe(false);
  });
});
