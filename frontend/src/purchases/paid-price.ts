import { formatAmount } from '../api/money';
import { toTenThousandths } from '../api/quantity';

// Espelho de `backend/src/purchases/paid-price.ts` (2026-12-19): o caixa vê o preço pago enquanto
// digita o desconto do item, antes de salvar. A conta que vale é a do servidor.

const SCALE = 10_000n;

/** Inteiro em décimos de milésimo para texto com 4 casas fixas ('6.7900'), como o backend. */
function formatScale4(scaled: bigint): string {
  const decimals = String(scaled % SCALE).padStart(4, '0');
  return `${scaled / SCALE}.${decimals}`;
}

/** Divide `numerator` por `divisor` (ambos ≥ 0) arredondando meio sobe. */
const divideHalfUp = (numerator: bigint, divisor: bigint): bigint =>
  (2n * numerator + divisor) / (2n * divisor);

/**
 * Unitário pago: `unitPrice − discount ÷ quantity`, 4 casas, meio sobe, sem float. Sem desconto,
 * devolve o `unitPrice` sem mexer (quem mostra compara `pago !== unitário`).
 *
 * @example paidUnitPriceOf('7.15', '6', '2.16') // '6.7900'
 */
export function paidUnitPriceOf(
  unitPrice: string,
  quantity: string,
  discount: string,
): string {
  const discountScaled = toTenThousandths(discount);
  if (discountScaled === 0n) return unitPrice;
  const quantityScaled = toTenThousandths(quantity);
  if (quantityScaled <= 0n)
    throw new Error(
      `Quantidade do item ${quantity} inválida: esperado maior que zero`,
    );
  const net =
    toTenThousandths(unitPrice) * quantityScaled - discountScaled * SCALE;
  return formatScale4(divideHalfUp(net > 0n ? net : 0n, quantityScaled));
}

/**
 * Valor de até 4 casas no padrão brasileiro, sem os zeros que sobram depois da 2ª casa: o unitário
 * pago chega com 4 casas fixas ('6.7900') e se lê como os outros preços.
 *
 * @example formatPaidAmount('6.7900') // '6,79'
 */
export function formatPaidAmount(value: string): string {
  const [integerPart, decimals = ''] = value.split('.');
  const trimmed = decimals.replace(/0+$/, '').padEnd(2, '0');
  return formatAmount(`${integerPart}.${trimmed}`);
}
