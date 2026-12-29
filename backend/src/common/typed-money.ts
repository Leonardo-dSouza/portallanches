/** Valor em reais como se digita no celular: "1.234,50", "5,5", "5.25" ou "35". Para compor expressões. */
export const TYPED_MONEY =
  '\\d{1,3}(?:\\.\\d{3})+(?:,\\d{1,2})?|\\d{1,8}(?:[.,]\\d{1,2})?';

/**
 * O valor digitado com 2 casas, sem float.
 *
 * @example typedMoney('1.234,5') // '1234.50'
 */
export function typedMoney(text: string): string {
  const plain = /,|\.\d{3}/.test(text)
    ? text.replaceAll('.', '').replace(',', '.')
    : text;
  const [reais, cents = ''] = plain.split('.');
  return `${Number(reais)}.${cents.padEnd(2, '0')}`;
}
