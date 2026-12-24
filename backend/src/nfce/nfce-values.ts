import { UnprocessableEntityException } from '@nestjs/common';
import { describeReceived } from '../common/received-value.js';
import type { NfcePage } from './nfce-invoice.js';

// Leitura dos valores da nota, igual para a página da SEFAZ e para o texto copiado dela (2026-12-23).

// Formato brasileiro da página: milhar com ponto e decimal com vírgula ("1.234,56", "3,107").
const BR_NUMBER = /^(\d{1,3}(\.\d{3})+|\d+)(,\d+)?$/;
const GENERAL_INFO =
  /Número:\s*(\d+)\s*Série:\s*(\d+)\s*Emissão:\s*(\d{2})\/(\d{2})\/(\d{4}) (\d{2}:\d{2}:\d{2})/;
// SP não tem horário de verão desde 2019 (Decreto 9.772): a emissão da nota é sempre -03:00.
const SAO_PAULO_OFFSET = '-03:00';

/**
 * Número da página sem passar por float; recusa o que não estiver no formato dela.
 *
 * @example brDecimal('1.234,5', 'Qtde.') // '1234.5'
 */
export function brDecimal(raw: string | undefined, field: string): string {
  if (raw === undefined || !BR_NUMBER.test(raw))
    throw pageChanged(field, raw ?? null, 'número como 1.234,56');
  const [integerPart, decimals = ''] = raw.replace(/\./g, '').split(',');
  const trimmed = decimals.replace(/0+$/, '');
  return `${Number(integerPart)}${trimmed ? `.${trimmed}` : ''}`;
}

/**
 * Valor em reais com 2 casas.
 *
 * @example brMoney('1.234,5', 'Valor total') // '1234.50'
 */
export function brMoney(raw: string | undefined, field: string): string {
  const [integerPart, decimals = ''] = brDecimal(raw, field).split('.');
  if (decimals.length > 2)
    throw pageChanged(
      field,
      raw ?? null,
      'valor com até 2 casas, como 1.234,56',
    );
  return `${integerPart}.${decimals.padEnd(2, '0')}`;
}

/**
 * Campo fora do formato conhecido da SEFAZ (422 com o recebido e o esperado).
 *
 * @example throw pageChanged('CNPJ', null, 'CNPJ com 14 números')
 */
export function pageChanged(
  field: string,
  raw: string | null,
  expected: string,
): UnprocessableEntityException {
  return new UnprocessableEntityException(
    `A página da SEFAZ mudou: "${field}" veio ${describeReceived(raw)}, esperado ${expected}`,
  );
}

/**
 * Número, série e emissão, da linha "Número: 12 Série: 1 Emissão: 13/12/2026 17:14:11".
 *
 * @example generalInfoOf('Número: 12 Série: 1 Emissão: 13/12/2026 17:14:11').series // 1
 */
export function generalInfoOf(
  text: string | null,
): Pick<NfcePage, 'number' | 'series' | 'issuedAt'> {
  const match = GENERAL_INFO.exec(text ?? '');
  if (!match)
    throw pageChanged('Informações gerais', text, 'Número, Série e Emissão');
  const [, number, series, day, month, year, time] = match;
  const issuedAt = new Date(
    `${year}-${month}-${day}T${time}${SAO_PAULO_OFFSET}`,
  );
  if (Number.isNaN(issuedAt.getTime()))
    throw pageChanged('Emissão', `${day}/${month}/${year} ${time}`, 'uma data');
  return { number: Number(number), series: Number(series), issuedAt };
}
