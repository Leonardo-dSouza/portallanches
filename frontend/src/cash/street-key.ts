import { toNeighborhoodKey } from './neighborhood-key';

// Abreviações comuns no papel: "R. Laranjeiras" e "Av Brasil" viram a forma por extenso na chave.
// Desde 2026-12-18 o "Rua" (e o "R.") sai da chave, em vez de virar "rua ": ver IMPLIED_STREET_TYPE.
const ABBREVIATIONS: readonly [RegExp, string][] = [
  [/^av\.?\s/, 'avenida '],
  [/^tv\.?\s/, 'travessa '],
];

// "Rua" é o tipo que fica subentendido: "Rua Cerejeira" e "Cerejeira" são a mesma rua. As ruas da
// produção ganharam o "Rua" (2026-12-18, pedido do usuário) e o caixa seguia digitando sem ele, então
// a sugestão e o bairro automático deixariam de achar a rua cadastrada. Avenida e travessa continuam
// na chave: "Av. Brasil" não é a "Rua Brasil".
const IMPLIED_STREET_TYPE = /^(?:r|rua)\.?\s/;

/**
 * Chave de comparação de rua: sem acento, minúsculas, sem o "Rua" do começo e abreviação expandida.
 *
 * @example toStreetKey(' R. São João ') // 'sao joao'
 */
export function toStreetKey(street: string): string {
  return ABBREVIATIONS.reduce(
    (key, [pattern, full]) => key.replace(pattern, full),
    toNeighborhoodKey(street).replace(IMPLIED_STREET_TYPE, ''),
  );
}

/**
 * Troca o que o caixa digitou pela grafia de uma rua já cadastrada, se for a mesma rua;
 * senão devolve o texto aparado. Evita "rua laranjeiras" e "Rua Laranjeiras" no ranking.
 *
 * @example snapStreet('r. laranjeiras', ['Rua Laranjeiras']) // 'Rua Laranjeiras'
 */
export function snapStreet(typed: string, known: readonly string[]): string {
  const key = toStreetKey(typed);
  return known.find((street) => toStreetKey(street) === key) ?? typed.trim();
}
