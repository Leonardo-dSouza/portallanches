import { parseToScale } from './price-alert.js';

// Preço pago com o desconto do item (2026-12-19): a nota guarda unitário e total como a SEFAZ mostra,
// e o desconto digitado do cupom vive à parte; todo leitor de preço passa por aqui.

const PRICE_SCALE = 4;
const PRICE_SCALE_FACTOR = 10_000n;

/** Inteiro em escala 4 para texto com 4 casas fixas (o front compara a string com o unitário). */
function formatFixedScale4(scaled: bigint): string {
  const integerPart = scaled / PRICE_SCALE_FACTOR;
  const decimals = String(scaled % PRICE_SCALE_FACTOR).padStart(
    PRICE_SCALE,
    '0',
  );
  return `${integerPart}.${decimals}`;
}

function positiveScale4(quantity: string, label: string): bigint {
  const scaled = parseToScale(quantity, PRICE_SCALE);
  if (scaled <= 0n) {
    throw new Error(
      `Quantidade ${label} ${quantity} inválida: esperado maior que zero`,
    );
  }
  return scaled;
}

/** Divide `numerator` por `divisor` (ambos ≥ 0) arredondando meio sobe. */
function divideHalfUp(numerator: bigint, divisor: bigint): bigint {
  return (2n * numerator + divisor) / (2n * divisor);
}

/**
 * Unitário pago: `unitPrice − discount ÷ quantity`, 4 casas, meio sobe, sem float. Sem desconto,
 * devolve o `unitPrice` sem mexer, para quem mostra comparar `paidUnitPrice !== unitPrice`.
 *
 * @example paidUnitPriceOf('7.15', '6', '2.16') // '6.7900'
 */
export function paidUnitPriceOf(
  unitPrice: string,
  quantity: string,
  discount: string,
): string {
  const discountScaled = parseToScale(discount, PRICE_SCALE);
  if (discountScaled === 0n) return unitPrice;
  const quantityScaled = positiveScale4(quantity, 'do item');
  const gross = parseToScale(unitPrice, PRICE_SCALE) * quantityScaled;
  const net = gross - discountScaled * PRICE_SCALE_FACTOR;
  return formatFixedScale4(divideHalfUp(net > 0n ? net : 0n, quantityScaled));
}

/**
 * Custo unitário do lote pelo preço pago: `paidUnitPrice × itemQuantity ÷ lotQuantity`, 4 casas,
 * meio sobe (a mesma conta de `paidUnitCost` com a base = lote ÷ item, sem arredondar a base).
 *
 * @example paidLotUnitCost('43.09', '1', '36') // '1.1969'
 */
export function paidLotUnitCost(
  paidUnitPrice: string,
  itemQuantity: string,
  lotQuantity: string,
): string {
  const lotScaled = positiveScale4(lotQuantity, 'do lote');
  const linePaid =
    parseToScale(paidUnitPrice, PRICE_SCALE) *
    parseToScale(itemQuantity, PRICE_SCALE);
  return formatFixedScale4(divideHalfUp(linePaid, lotScaled));
}

/** Linha de nota como vem do banco (Decimal) ou de um teste: só precisa virar texto. */
interface DecimalInvoiceLine {
  quantity: { toString(): string };
  unitPrice: { toString(): string };
  discount: { toString(): string };
}

/** Quantidade, unitário e unitário pago de uma linha, em texto. */
export interface PaidLinePrices {
  quantity: string;
  unitPrice: string;
  paidUnitPrice: string;
}

/**
 * Quantidade, unitário e unitário pago de uma linha do banco, em texto: a conta que todo leitor de
 * preço de item de nota faz (2026-12-19).
 *
 * @example paidPricesOfLine(row) // { quantity: '6', unitPrice: '7.15', paidUnitPrice: '6.7900' }
 */
export function paidPricesOfLine(line: DecimalInvoiceLine): PaidLinePrices {
  const quantity = line.quantity.toString();
  const unitPrice = line.unitPrice.toString();
  const discount = line.discount.toString();
  return {
    quantity,
    unitPrice,
    paidUnitPrice: paidUnitPriceOf(unitPrice, quantity, discount),
  };
}
