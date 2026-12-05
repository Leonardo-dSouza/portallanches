import { describe, expect, it } from 'vitest';
import { linkPackageForLine } from './link-unit.js';

const FARDO = { baseQuantity: '12', label: 'fardo 12', unit: 'FD' };

describe('linkPackageForLine', () => {
  it('linha em outra unidade conta avulso: 12 UN de uma ligação de fardo é base 1', () => {
    expect(linkPackageForLine(FARDO, 'UN')).toEqual({
      baseQuantity: '1',
      label: null,
    });
  });

  it('mesma unidade com outra caixa ou espaço usa a embalagem gravada', () => {
    expect(linkPackageForLine(FARDO, 'fd ')).toEqual({
      baseQuantity: '12',
      label: 'fardo 12',
    });
  });

  it('ligação antiga sem unidade vale para qualquer linha', () => {
    expect(linkPackageForLine({ ...FARDO, unit: null }, 'UN')).toEqual({
      baseQuantity: '12',
      label: 'fardo 12',
    });
  });
});
