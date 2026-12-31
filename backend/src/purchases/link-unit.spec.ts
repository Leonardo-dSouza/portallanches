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

  // 2026-12-30: a nota fiscal da loja escreve "UNID" e o cupom "UN"; o pacote de 50 copos contaria como 1.
  it.each(['UN', 'un', 'Und', 'UNIDADE'])(
    'ligação em UNID vale para a linha em %s: é a mesma unidade',
    (lineUnit) => {
      const link = { baseQuantity: '50', label: null, unit: 'UNID' };
      expect(linkPackageForLine(link, lineUnit).baseQuantity).toBe('50');
    },
  );

  it('UND1 e UND9 são embalagens diferentes no mercado: não se misturam', () => {
    const link = { baseQuantity: '12', label: null, unit: 'UND9' };
    expect(linkPackageForLine(link, 'UND1').baseQuantity).toBe('1');
  });
});
