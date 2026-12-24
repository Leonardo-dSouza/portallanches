import { UnprocessableEntityException } from '@nestjs/common';
import {
  CONSUMER_ADDRESS,
  CONSUMER_CPF,
  CONSUMER_NAME,
  nfcePageHtml,
  nfcePastedText,
  SAVED_PAGE,
  type FixturePage,
} from './nfce-page.fixture.js';
import {
  looksLikePastedInvoice,
  readPastedInvoice,
} from './nfce-pasted-text.js';
import { readSavedNfcePage } from './nfce-saved-page.js';

const itemOf = (description: string) => ({
  description,
  code: '55',
  quantity: '1',
  unit: 'UN',
  unitPrice: '2,5',
  total: '2,50',
});

/** Nota só com os itens dados, com os totais que fecham. */
function pageWithItems(
  items: FixturePage['items'],
  total: string,
): FixturePage {
  return {
    ...SAVED_PAGE,
    items,
    itemsTotal: total,
    discount: null,
    amountDue: total,
  };
}

function errorOf(text: string): Error {
  try {
    readPastedInvoice(text);
  } catch (error) {
    if (error instanceof Error) return error;
  }
  throw new Error('esperado que a leitura do texto falhasse');
}

describe('readPastedInvoice', () => {
  it('lê a mesma nota que a página da SEFAZ', () => {
    expect(readPastedInvoice(nfcePastedText(SAVED_PAGE))).toEqual(
      readSavedNfcePage(nfcePageHtml(SAVED_PAGE)),
    );
  });

  it.each([
    ['tudo numa linha', (text: string) => text.replace(/\s+/g, ' ')],
    ['quebra em todo espaço', (text: string) => text.replace(/\s+/g, '\r\n')],
    ['espaço duro', (text: string) => text.replace(/[ \t]/g, '\u00a0')],
    ['acento decomposto', (text: string) => text.normalize('NFD')],
  ])('não depende da quebra do texto: %s', (_case, change) => {
    expect(readPastedInvoice(change(nfcePastedText(SAVED_PAGE)))).toEqual(
      readPastedInvoice(nfcePastedText(SAVED_PAGE)),
    );
  });

  it('sem a linha de descontos, o desconto é zero', () => {
    const page = pageWithItems([itemOf('PAO')], '2,50');
    expect(readPastedInvoice(nfcePastedText(page))).toMatchObject({
      discount: '0.00',
      amountDue: '2.50',
    });
  });

  it('sem "Valor total", o total é o a pagar mais o desconto', () => {
    const page = { ...SAVED_PAGE, itemsTotal: null };
    expect(readPastedInvoice(nfcePastedText(page)).itemsTotal).toBe('1325.62');
  });

  it('aceita nome de item com parênteses', () => {
    const page = pageWithItems(
      [itemOf('BISCOITO (LEVE 3) 90G'), itemOf('SUCO (UVA)')],
      '5,00',
    );
    const names = readPastedInvoice(nfcePastedText(page)).items.map(
      (item) => item.description,
    );
    expect(names).toEqual(['BISCOITO (LEVE 3) 90G', 'SUCO (UVA)']);
  });

  it('lê nota de 60 itens', () => {
    const items = Array.from({ length: 60 }, () => itemOf('PAO'));
    const invoice = readPastedInvoice(
      nfcePastedText(pageWithItems(items, '150,00')),
    );
    expect(invoice.items).toHaveLength(60);
    expect(invoice.items[59].position).toBe(60);
  });

  it('quantidade total diferente do número de itens não é erro', () => {
    const text = nfcePastedText(SAVED_PAGE).replace(
      'Qtd. total de itens:3',
      'Qtd. total de itens:14',
    );
    expect(readPastedInvoice(text).items).toHaveLength(3);
  });
});

describe('readPastedInvoice recusa', () => {
  it.each([
    [
      'CNPJ',
      { cnpj: '99.222.333/0001-81' },
      /CNPJ 99222333000181, esperado 11/,
    ],
    ['série', { series: '9' }, /série 9, esperado 1/],
    ['número', { number: '77' }, /número 77, esperado 1234/],
  ])('%s diferente da chave', (_field, change, message) => {
    const error = errorOf(nfcePastedText({ ...SAVED_PAGE, ...change }));
    expect(error).toBeInstanceOf(UnprocessableEntityException);
    expect(error.message).toMatch(message);
  });

  it('soma dos itens que não fecha, dizendo os dois valores', () => {
    const error = errorOf(
      nfcePastedText({ ...SAVED_PAGE, items: SAVED_PAGE.items.slice(1) }),
    );
    expect(error).toBeInstanceOf(UnprocessableEntityException);
    expect(error.message).toMatch(/1276\.38.*1325\.62/);
  });

  it('total menos desconto diferente do valor a pagar', () => {
    const error = errorOf(
      nfcePastedText({ ...SAVED_PAGE, amountDue: '1.300,00' }),
    );
    expect(error.message).toMatch(/1320\.00.*1300\.00/);
  });

  it('item cortado no meio, em vez de juntar com o seguinte', () => {
    const text = nfcePastedText(SAVED_PAGE).replace('Qtde.:1,234', '');
    expect(errorOf(text).message).toMatch(/2 de 3 itens/);
  });

  it('emissão com data que não existe', () => {
    const page = { ...SAVED_PAGE, issuedAt: '45/13/2026 17:14:11' };
    expect(errorOf(nfcePastedText(page))).toBeInstanceOf(
      UnprocessableEntityException,
    );
  });

  it.each(['Chave de acesso:', 'CNPJ:', 'Valor a pagar R$:', 'Emissão:'])(
    'texto sem "%s" pede para copiar tudo de novo',
    (label) => {
      const error = errorOf(
        nfcePastedText(SAVED_PAGE).replaceAll(label, 'xxx'),
      );
      expect(error).toBeInstanceOf(UnprocessableEntityException);
      expect(error.message).toMatch(/selecione tudo/);
    },
  );
});

describe('dados do consumidor no texto colado', () => {
  const secrets = [CONSUMER_CPF, CONSUMER_NAME, CONSUMER_ADDRESS];
  const text = nfcePastedText(SAVED_PAGE);

  it('não entram na nota', () => {
    const invoice = JSON.stringify(readPastedInvoice(text));
    for (const secret of secrets) expect(invoice).not.toContain(secret);
  });

  it.each([
    ['chave cortada', text.replace('3411 2345 6780', '')],
    ['sem chave', text.replaceAll('Chave de acesso', '')],
    ['totais errados', text.replace('1.320,00', '9,99')],
    ['sem itens', text.replaceAll('(Código:', '')],
    ['só o fim do texto', text.slice(text.lastIndexOf('Consumidor'))],
  ])('não aparecem no erro: %s', (_case, broken) => {
    const { message } = errorOf(broken);
    for (const secret of secrets) expect(message).not.toContain(secret);
  });
});

describe('looksLikePastedInvoice', () => {
  const text = nfcePastedText(SAVED_PAGE);

  it.each([
    ['a nota inteira', text],
    ['só o começo', text.slice(0, 200)],
    ['só o meio', text.slice(250, 420)],
    ['só o consumidor', text.slice(text.lastIndexOf('Consumidor'))],
    ['acento decomposto', text.normalize('NFD')],
  ])('reconhece %s, para nunca ir ao assistente', (_case, part) => {
    expect(looksLikePastedInvoice(part)).toBe(true);
  });

  it.each([
    'quanto vendi hoje?',
    'desconto total do mês?',
    'qual o valor a pagar das contas?',
    'fora 4',
  ])('não confunde com pergunta: %s', (question) => {
    expect(looksLikePastedInvoice(question)).toBe(false);
  });
});
