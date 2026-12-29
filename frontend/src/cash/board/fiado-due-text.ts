/** @example fiadoDueText(2) // '2 fiados de outras noites a cobrar' */
export const fiadoDueText = (count: number): string =>
  count === 1
    ? '1 fiado de outra noite a cobrar'
    : `${count} fiados de outras noites a cobrar`;

/**
 * O mesmo aviso, curto, para a faixa da coluna A receber; null sem fiado.
 *
 * @example fiadoRailText(1) // '1 fiado a cobrar'
 */
export function fiadoRailText(count: number): string | null {
  if (count === 0) return null;
  return count === 1 ? '1 fiado a cobrar' : `${count} fiados a cobrar`;
}
