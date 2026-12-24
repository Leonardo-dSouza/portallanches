import { UnprocessableEntityException } from '@nestjs/common';
import { keyFieldsOf } from './nfce-access-key.js';
import type { NfcePage } from './nfce-invoice.js';

/**
 * O CNPJ, a série e o número lidos têm de ser os da chave (422 com o lido e o esperado).
 *
 * @example assertPageOfKey('3526…', page) // ok, ou 422 "… número 999, esperado 1234"
 */
export function assertPageOfKey(accessKey: string, page: NfcePage): void {
  const key = keyFieldsOf(accessKey);
  const differ = (field: string, found: unknown, expected: unknown) =>
    new UnprocessableEntityException(
      `A página não bate com a chave ${accessKey}: ${field} ${String(found)}, esperado ${String(expected)}`,
    );
  if (page.issuerCnpj !== key.issuerCnpj)
    throw differ('CNPJ', page.issuerCnpj, key.issuerCnpj);
  if (page.series !== key.series)
    throw differ('série', page.series, key.series);
  if (page.number !== key.number)
    throw differ('número', page.number, key.number);
}
