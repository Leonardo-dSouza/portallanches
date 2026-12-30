import { looksLikePastedReceipt } from './pasted-receipt.js';
import { RECEIPT, WIDE_RECEIPT } from './receipt.fixture.js';

describe('looksLikePastedReceipt', () => {
  it.each([
    ['com cabeçalho', RECEIPT],
    ['com o valor longe do rótulo', WIDE_RECEIPT],
    ['com linhas em branco', RECEIPT.replaceAll('\n', '\n\n')],
    ['com CNPJ', 'Loja\nCNPJ 11.222.333/0001-81\nTotal: 1.035,90'],
    ['só itens e total', 'QUEIJO 20,00\nPRESUNTO 15,90\nTOTAL 35,90'],
  ])('%s', (_case, text) => {
    expect(looksLikePastedReceipt(text)).toBe(true);
  });

  it.each([
    'quanto vendi hoje?',
    'qual o total do cupom de 35,90',
    'desconto 11 1,60\ndesconto 12 3,60\ndesconto 13 6,24',
    'vendi 20,00\ne 15,90\ntotal 35,90, está certo?',
    'total de vendas\nda semana\npor dia',
    '',
  ])('não é cupom: %j', (text) => {
    expect(looksLikePastedReceipt(text)).toBe(false);
  });
});
