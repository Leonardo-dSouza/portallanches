import { GLOSSARY_TEXT } from './command-glossary.js';
import { parseInvoiceCommand } from './invoice-command.js';

describe('parseInvoiceCommand', () => {
  it.each([
    ['fora 4', { kind: 'outside', positions: [4] }],
    ['fora 4 5', { kind: 'outside', positions: [4, 5] }],
    ['fora 4, 5', { kind: 'outside', positions: [4, 5] }],
    ['fora 4 e 5', { kind: 'outside', positions: [4, 5] }],
    ['fora 4 4', { kind: 'outside', positions: [4] }],
    ['dentro 4', { kind: 'inside', positions: [4] }],
    ['desconto 2 5,00', { kind: 'discount', position: 2, amount: '5.00' }],
    ['desconto 2 5', { kind: 'discount', position: 2, amount: '5.00' }],
    ['desconto 2 R$ 5,5', { kind: 'discount', position: 2, amount: '5.50' }],
    [
      'desconto 2 1.234,50',
      { kind: 'discount', position: 2, amount: '1234.50' },
    ],
    ['desconto 2 5.25', { kind: 'discount', position: 2, amount: '5.25' }],
    ['desconto 2 0', { kind: 'discount', position: 2, amount: '0.00' }],
    ['sem estoque 2', { kind: 'withoutStock', positions: [2] }],
    ['sem estoque', { kind: 'withoutStock', positions: 'all' }],
    ['com estoque 2 3', { kind: 'withStock', positions: [2, 3] }],
    ['com estoque', { kind: 'withStock', positions: 'all' }],
    ['tipo', { kind: 'listTypes' }],
    ['tipo 2', { kind: 'type', choice: 2 }],
    ['dia 22/12', { kind: 'date', day: 22, month: 12 }],
    ['dia 5/1', { kind: 'date', day: 5, month: 1 }],
    ['confirmar', { kind: 'confirm' }],
    ['cancelar', { kind: 'cancel' }],
    ['ajuda', { kind: 'help' }],
  ])('%s', (text, command) => {
    expect(parseInvoiceCommand(text)).toEqual(command);
  });

  it.each(['  FORA   4 ', 'Fora 4.', 'fora\n4'])(
    'maiúsculas, espaços e ponto no fim não atrapalham: %j',
    (text) => {
      expect(parseInvoiceCommand(text)).toEqual({
        kind: 'outside',
        positions: [4],
      });
    },
  );

  it.each([
    ['fora', 'fora 4'],
    ['desconto', 'desconto 2 5,00'],
    ['desconto 2', 'desconto 2 5,00'],
    ['desconto 2 5,00 3', 'desconto 2 5,00'],
    ['desconto 2 R$', 'desconto 2 5,00'],
    ['dia', 'dia 22/12'],
    ['dia 22', 'dia 22/12'],
    ['tipo 2 3', 'tipo 2'],
    ['confirmar 2', 'confirmar'],
  ])('%s é incompleto e ensina o formato', (text, example) => {
    expect(parseInvoiceCommand(text)).toEqual({ kind: 'incomplete', example });
  });

  it.each([
    '2',
    'desconto total do mês?',
    'dia mais fraco do mês?',
    'dia 22/12 vendi quanto?',
    'tipo de gasto maior?',
    'tipos',
    'fora o iFood, quanto vendi?',
    'sem estoque de quê?',
    'com estoque baixo tem o quê?',
    'confirmar pedido 12?',
    'quanto vendi hoje?',
    '',
  ])('%j é pergunta ao assistente', (text) => {
    expect(parseInvoiceCommand(text)).toBeNull();
  });
});

describe('GLOSSARY_TEXT', () => {
  const examples = [...GLOSSARY_TEXT.matchAll(/^• (.+?):/gm)].map((m) => m[1]);

  it('é o texto aprovado pelo usuário', () => {
    expect(GLOSSARY_TEXT).toBe(`Como lançar uma nota
Mande a foto do QR Code do cupom. Confira o resumo e toque em Confirmar.

Para corrigir, use o número do item no resumo:
• fora 4: o item 4 não é da lanchonete
• dentro 4: o item 4 é da lanchonete
• desconto 2 5,00: o item 2 teve R$ 5,00 de desconto
• desconto 2 0: tira o desconto do item 2
• sem estoque 2: o item 2 não entra no estoque
• com estoque 2: o item 2 volta a entrar
• tipo: mostra os tipos de gasto; tipo 2 escolhe
• dia 22/12: lança na noite de 22/12
• cancelar: desiste da nota

Qualquer outra mensagem é uma pergunta: "quanto vendi hoje?"`);
  });

  it('todo exemplo funciona como comando', () => {
    expect(examples).toHaveLength(9);
    for (const example of [...examples, 'tipo 2'])
      expect(parseInvoiceCommand(example)).toMatchObject({
        kind: expect.not.stringMatching('incomplete'),
      });
  });
});
