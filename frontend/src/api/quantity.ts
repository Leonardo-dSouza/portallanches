/**
 * Decimal digitado (vírgula ou ponto, até `maxDecimals` casas) no formato da API, sem float.
 *
 * @example toApiDecimal('39,90', 4) // '39.9'
 */
export function toApiDecimal(
  typed: string,
  maxDecimals: number,
): string | null {
  const text = typed.trim();
  const pattern = new RegExp(`^\\d+([.,]\\d{1,${maxDecimals}})?$`);
  if (!pattern.test(text)) return null;
  const [integerPart, decimals = ''] = text.replace(',', '.').split('.');
  const trimmed = decimals.replace(/0+$/, '');
  return `${Number(integerPart)}${trimmed ? `.${trimmed}` : ''}`;
}

/**
 * Quantidade digitada (vírgula ou ponto, até 3 casas) no formato da API, sem float.
 *
 * @example toApiQuantity('2,50') // '2.5'
 * @example toApiQuantity('2 kg') // null
 */
export function toApiQuantity(typed: string): string | null {
  return toApiDecimal(typed, 3);
}

/**
 * Quantidade da API no padrão brasileiro (vírgula decimal), também usada para edição.
 *
 * @example formatQuantity('2.5') // '2,5'
 */
export function formatQuantity(apiQuantity: string): string {
  return apiQuantity.replace('.', ',');
}

/**
 * Quantidade normalizada em milésimos inteiros (BigInt), para somar e comparar sem float.
 *
 * @example toMilli('2.5') // 2500n
 */
export const toMilli = (quantity: string): bigint => {
  const [integerPart, decimals = ''] = quantity.split('.');
  return BigInt(integerPart) * 1000n + BigInt(decimals.padEnd(3, '0'));
};

/**
 * Milésimos de volta ao texto normalizado (sem zeros à direita).
 *
 * @example fromMilli(2500n) // '2.5'
 */
export function fromMilli(milli: bigint | number): string {
  const value = typeof milli === 'bigint' ? milli : BigInt(milli);
  const decimals = String(value % 1000n)
    .padStart(3, '0')
    .replace(/0+$/, '');
  const integerPart = String(value / 1000n);
  return decimals ? `${integerPart}.${decimals}` : integerPart;
}

/**
 * Multiplica quantidades da API sem float (mesma regra do backend); null se passar de 3 casas.
 * Só para mostrar a prévia da conversão: quem converte de verdade é o servidor.
 *
 * @example multiplyQuantities('2', '6') // '12'
 */
export function multiplyQuantities(a: string, b: string): string | null {
  const product = toMilli(a) * toMilli(b);
  if (product % 1000n !== 0n) return null;
  return fromMilli(product / 1000n);
}

// Quatro casas, como a coluna da nota (`purchase_invoice_items.quantity`).
const SUM_SCALE = 10_000n;

/**
 * Decimal da API em décimos de milésimo inteiros (BigInt), até 4 casas, sem float.
 *
 * @example toTenThousandths('7.15') // 71500n
 */
export const toTenThousandths = (quantity: string): bigint => {
  const [integerPart, decimals = ''] = quantity.split('.');
  return (
    BigInt(integerPart) * SUM_SCALE +
    BigInt(decimals.padEnd(4, '0').slice(0, 4))
  );
};

/**
 * Soma quantidades da API sem float (peso de várias linhas da nota).
 *
 * @example sumQuantities(['1.248', '1.128', '1.352']) // '3.728'
 */
export function sumQuantities(quantities: string[]): string {
  const total = quantities.reduce((sum, q) => sum + toTenThousandths(q), 0n);
  const decimals = String(total % SUM_SCALE)
    .padStart(4, '0')
    .replace(/0+$/, '');
  const integerPart = String(total / SUM_SCALE);
  return decimals ? `${integerPart}.${decimals}` : integerPart;
}
