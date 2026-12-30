import { readInvoiceMessage } from './invoice-message.js';
import { RECEIPT } from './receipt.fixture.js';

const discount = (position: number, amount: string) => ({
  kind: 'discount',
  position,
  amount,
});

const commandsOf = (text: string) => {
  const message = readInvoiceMessage(text);
  return message?.kind === 'lines'
    ? message.lines.map(({ command }) => command)
    : message;
};

describe('readInvoiceMessage: mensagens reais de 2026-12-30', () => {
  it('quatro descontos, com "no itens" e uma linha vazia', () => {
    const text =
      'Desconto no itens 13 6,24\nDesconto no item 12 3,60\nDesconto no item 11 1,60\n\nDesconto no item 2 1,68';
    expect(commandsOf(text)).toEqual([
      discount(13, '6.24'),
      discount(12, '3.60'),
      discount(11, '1.60'),
      discount(2, '1.68'),
    ]);
  });

  it('dois descontos', () => {
    expect(commandsOf('Desconto 11 1,60\nDesconto 12 3,60')).toEqual([
      discount(11, '1.60'),
      discount(12, '3.60'),
    ]);
  });

  it('"Descknto 11 1,60"', () => {
    expect(readInvoiceMessage('Descknto 11 1,60')).toEqual({
      kind: 'command',
      command: discount(11, '1.60'),
    });
  });
});

describe('readInvoiceMessage: várias linhas', () => {
  it('um comando só, quebrado em duas linhas, continua um comando', () => {
    expect(readInvoiceMessage('fora 4\n5')).toEqual({
      kind: 'command',
      command: { kind: 'outside', positions: [4, 5] },
    });
  });

  it('a linha que não é comando fica marcada, com o texto dela', () => {
    expect(readInvoiceMessage(' fora 4 \nquanto vendi hoje?')).toEqual({
      kind: 'lines',
      lines: [
        { text: 'fora 4', command: { kind: 'outside', positions: [4] } },
        { text: 'quanto vendi hoje?', command: null },
      ],
    });
  });

  it('pergunta em duas linhas vai ao assistente', () => {
    expect(readInvoiceMessage('desconto total\ndo mês?')).toBeNull();
  });
});

describe('readInvoiceMessage: correção que não deu para entender', () => {
  it.each([
    'desconto 1,60 no item 11',
    'desconto 10% no item 2',
    'item 12 desconto 3,60',
    'tira o item 4',
    'fora 4 cebola',
    'sem estoque 2 cebola',
    'desconto no item',
    'cem estoque 2',
    'sem estoqe',
    'confrmar',
    'itens 4 e 5 sem desconto',
    'canclar',
  ])('%j', (text) => {
    expect(readInvoiceMessage(text)).toEqual({ kind: 'unclear' });
  });

  it.each([
    'desconto total do mês?',
    'quanto dei de desconto no item 4',
    'desconto total de dezembro de 2026',
    'desconto dia 22/12',
    'com estoque abaixo de 10',
    'quanto vendi hoje?',
    'obrigado',
    '2',
    '',
  ])('pergunta ou conversa vai ao assistente: %j', (text) => {
    expect(readInvoiceMessage(text)).toBeNull();
  });
});

it('cupom colado em texto é reconhecido', () => {
  expect(readInvoiceMessage(RECEIPT)).toEqual({ kind: 'receipt' });
});
