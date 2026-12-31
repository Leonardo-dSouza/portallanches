import type { PurchaseDocument } from '../../nfce/nfce-invoice.js';

const linesOf = ({ items }: PurchaseDocument): string =>
  items
    .map(({ code, quantity, total }) => [code, quantity, total].join())
    .join('|');

/**
 * Se os dois são a mesma compra. A nota tem chave; no cupom, comparam-se loja, dia, valor e linhas, sem as descrições,
 * que a leitura da foto pode escrever de outro jeito.
 *
 * @example isSameDocument(receipt, sameReceiptReadAgain) // true
 */
export function isSameDocument(
  one: PurchaseDocument,
  other: PurchaseDocument,
): boolean {
  if (one.accessKey !== null || other.accessKey !== null)
    return one.accessKey === other.accessKey;
  return (
    one.issuerCnpj === other.issuerCnpj &&
    one.issuedAt.getTime() === other.issuedAt.getTime() &&
    one.amountDue === other.amountDue &&
    linesOf(one) === linesOf(other)
  );
}
