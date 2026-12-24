import { BadRequestException } from '@nestjs/common';
import { typedInvoiceKey } from './typed-invoice-key.js';

const KEY = '35261011222333000181650010000012341123456780';
const LINK = 'https://www.nfce.fazenda.sp.gov.br/qrcode?p=';

describe('typedInvoiceKey', () => {
  it.each([
    ['link', `${LINK}${KEY}|3|1`],
    ['link com a barra codificada', `${LINK}${KEY}%7C3%7C1`],
    ['link de contingência', `${LINK}${KEY}|2|1|15|127.32|ABC=|1|FF`],
    ['link no meio da frase', `olha essa: ${LINK}${KEY}|3|1 obrigado`],
    ['44 números', KEY],
    ['44 números de 4 em 4', ` ${KEY.replace(/(.{4})/g, '$1 ')}`],
  ])('%s', (_case, text) => {
    expect(typedInvoiceKey(text)).toBe(KEY);
  });

  it.each([
    ['chave com número errado', `${KEY.slice(0, 43)}1`],
    ['chave faltando número', KEY.slice(0, 41)],
    ['link sem chave', 'https://www.nfce.fazenda.sp.gov.br/consulta'],
  ])('%s: 400', (_case, text) => {
    expect(() => typedInvoiceKey(text)).toThrow(BadRequestException);
  });

  it.each(['quanto vendi hoje?', '2', '11 98000 0001', 'fora 4'])(
    '%j não é nota: nulo',
    (text) => {
      expect(typedInvoiceKey(text)).toBeNull();
    },
  );
});
