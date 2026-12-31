/** Ligação de um código de nota com a embalagem e a unidade da linha em que foi gravada. */
export interface UnitAwareLink {
  baseQuantity: string;
  label: string | null;
  /** Unidade da linha da nota na hora de ligar ("FD"); nulo = ligação antiga, vale para qualquer linha. */
  unit: string | null;
}

/** Embalagem que vale para uma linha da nota: quantidade da base e rótulo. */
export interface LinePackage {
  baseQuantity: string;
  label: string | null;
}

/** Grafias da mesma unidade: a nota fiscal de uma loja diz "UNID" e o cupom dela "UN" (2026-12-30). */
const SINGLE_UNITS = new Set(['UN', 'UND', 'UNID', 'UNIDADE']);

const unitKey = (unit: string): string => {
  const key = unit.trim().toUpperCase();
  return SINGLE_UNITS.has(key) ? 'UN' : key;
};

const sameUnit = (a: string, b: string): boolean => unitKey(a) === unitKey(b);

/**
 * Embalagem da ligação para uma linha da nota. O mesmo código pode vir como fardo (`1 FD`) ou
 * avulso (`12 UN`) no mesmo mercado (Amstel da Spani, 2026-12-05: 12 UN entraram como 144 latas):
 * linha em outra unidade conta avulso, base 1 e sem rótulo.
 *
 * @example linkPackageForLine({ baseQuantity: '12', label: 'fardo 12', unit: 'FD' }, 'UN') // { baseQuantity: '1', label: null }
 */
export function linkPackageForLine(
  link: UnitAwareLink,
  lineUnit: string,
): LinePackage {
  if (!link.unit || sameUnit(link.unit, lineUnit))
    return { baseQuantity: link.baseQuantity, label: link.label };
  return { baseQuantity: '1', label: null };
}
