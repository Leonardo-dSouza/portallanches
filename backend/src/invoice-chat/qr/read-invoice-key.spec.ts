import { jpegHeader, qrPhoto } from './qr-image.fixture.js';
import { readInvoiceKey } from './read-invoice-key.js';

const KEY = '35261011222333000181650010000012341123456780';
const SEFAZ = 'https://www.nfce.fazenda.sp.gov.br/qrcode?p=';
const AD = 'https://promocao.example/baixe-o-app';

describe('readInvoiceKey', () => {
  it('lê a chave do QR Code comum', async () => {
    const photo = await qrPhoto([`${SEFAZ}${KEY}|3|1`]);
    expect(await readInvoiceKey(photo)).toBe(KEY);
  });

  it('do QR Code de contingência sai só a chave, sem os outros campos', async () => {
    const contingency = `${SEFAZ}${KEY}|2|1|15|127.32|6A6B2B${'0A'.repeat(17)}|1|${'F'.repeat(40)}`;
    expect(await readInvoiceKey(await qrPhoto([contingency]))).toBe(KEY);
  });

  it.each([
    ['propaganda primeiro', [AD, `${SEFAZ}${KEY}|3|1`]],
    ['nota primeiro', [`${SEFAZ}${KEY}|3|1`, AD]],
  ])('com dois QR Codes, vale o da nota: %s', async (_case, texts) => {
    expect(await readInvoiceKey(await qrPhoto(texts))).toBe(KEY);
  });

  it('só propaganda: nulo', async () => {
    expect(await readInvoiceKey(await qrPhoto([AD]))).toBeNull();
  }, 20_000);

  it('chave com dígito verificador errado: nulo', async () => {
    const wrong = `${KEY.slice(0, 43)}1`;
    const photo = await qrPhoto([`${SEFAZ}${wrong}|3|1`]);
    expect(await readInvoiceKey(photo)).toBeNull();
  }, 20_000);

  it.each([
    ['JPEG cortado', async () => (await qrPhoto([AD])).slice(0, 300)],
    ['arquivo que não é JPEG', async () => new TextEncoder().encode('oi')],
    ['imagem de 25 megapixels', async () => jpegHeader(5000, 5000)],
  ])('%s: nulo', async (_case, photo) => {
    expect(await readInvoiceKey(await photo())).toBeNull();
  });
});
