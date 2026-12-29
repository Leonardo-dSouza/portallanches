import { ChatScene, TONIGHT } from './expense-chat-fakes.fixture.js';

/** Uma compra de pão já lançada: tipo e lugar vêm dela. */
async function withHistory(supplyId = 10): Promise<ChatScene> {
  const chat = new ChatScene();
  chat.entry.created.push({
    userId: 1,
    expenseTypeId: 1,
    description: 'Pão de hambúrguer · Padaria Exemplo',
    amount: '30.00',
    items: [
      { supplyId, typedAmount: '2', packageName: 'Pacote', amount: '30.00' },
    ],
    businessDate: '2026-12-10',
  });
  return chat;
}

describe('compra com perguntas', () => {
  it('"gasto pão 35": pergunta tudo junto e grava com estoque', async () => {
    const chat = await withHistory();
    expect(await chat.say('gasto pão 35')).toBe(
      'Qual deles é "pão", quantos vieram e em qual lugar?',
    );
    expect(chat.titles()).toEqual([
      'Pão de hambúrguer',
      'Pão de hot dog',
      'Outro, só o gasto',
    ]);
    expect(await chat.tap('Pão de hambúrguer')).toBe(
      'Quantos vieram e em qual lugar?\nPode ser em pacotes ou un, como 2 pacotes.',
    );
    await chat.say('2 pacotes');
    expect(chat.titles()).toEqual(['Padaria Exemplo', 'Pular']);
    expect(await chat.tap('Padaria')).toBe(
      [
        'Confira a compra:',
        'Pão de hambúrguer · Padaria Exemplo',
        'Pago: R$ 35,00 (sem desconto)',
        'Tipo: Mercadoria · Noite: hoje (30/12)',
        'Gastos da noite: R$ 120,00 → R$ 155,00',
        'Estoque: 10 → 34 un (+24)',
        '',
        'Posso gravar e adicionar no estoque?',
      ].join('\n'),
    );
    expect(await chat.tap('Confirmar')).toBe(
      'Pronto! Gasto #154 gravado: R$ 35,00. Estoque: Pão de hambúrguer, +24 un.',
    );
    expect(chat.entry.created.at(-1)).toEqual({
      userId: 1,
      expenseTypeId: 1,
      description: 'Pão de hambúrguer · Padaria Exemplo',
      amount: '35.00',
      items: [
        {
          supplyId: 10,
          typedAmount: '2',
          packageName: 'Pacote',
          amount: '35.00',
        },
      ],
      businessDate: TONIGHT,
    });
  });

  it('"Outro, só o gasto" grava sem mexer no estoque', async () => {
    const chat = await withHistory();
    await chat.say('gasto pão 35 na Padaria Exemplo');
    await chat.tap('Outro');
    expect(await chat.tap('1.')).toContain('Não mexe no estoque');
    await chat.tap('Confirmar');
    expect(chat.entry.created.at(-1)).toMatchObject({
      description: 'Pão · Padaria Exemplo',
      items: [],
    });
  });

  it('a escolha também pode ser escrita', async () => {
    const chat = await withHistory();
    await chat.say('gasto pão 35');
    expect(await chat.say('pão de hot dog')).toContain('Quantos vieram');
    await chat.say('gasto pão 35');
    expect(await chat.say('outro')).toContain('qual é o tipo do gasto?');
  });
});

describe('compra numa mensagem', () => {
  it('nome completo, embalagem no plural e desconto: nenhuma pergunta', async () => {
    const chat = await withHistory(20);
    const text = await chat.say(
      'comprei 2 caixas refrigerante 2 l 90 no Mercado Exemplo desconto 10',
    );
    expect(text).toContain('Refrigerante 2 L · Mercado Exemplo');
    expect(text).toContain('Valor R$ 90,00 · desconto R$ 10,00');
    expect(text).toContain('Estoque: 10 → 22 un (+12)');
    await chat.tap('Confirmar');
    expect(chat.entry.created.at(-1)).toMatchObject({
      amount: '80.00',
      items: [{ supplyId: 20, packageName: 'Caixa', amount: '80.00' }],
    });
  });

  it.each([
    ['comprei 6 coca 2L por 60', 21],
    ['comprei 6 coca 2 l por 60', 21],
    ['comprei 6 coca cola 2 litros por 60', 21],
    ['comprei 6 coca 200ml por 20', 23],
    ['comprei 6 coca zero 600ml por 20', 25],
  ])('%s escolhe sozinho', async (text, supplyId) => {
    const chat = new ChatScene();
    await chat.say(text);
    const [line] = chat.drafts.rows[0].details.lines;
    expect(line.supply?.id).toBe(supplyId);
    expect(line.quantity).toBe('6');
  });

  it.each([
    ['comprei 6 coca por 60', 6],
    ['comprei 6 coca 600ml por 60', 3],
    ['comprei 2 kg de baco 40', 2],
    ['gasto pão 35', 3],
  ])('%s pergunta qual é', async (text, options) => {
    const chat = new ChatScene();
    expect(await chat.say(text)).toMatch(/^Qual (?:tamanho|deles é)/);
    expect(chat.titles()).toHaveLength(options);
  });

  it('nada parecido no estoque: segue só como gasto', async () => {
    const chat = new ChatScene();
    await chat.say('gasto 3 detergentes 12 no Mercado Exemplo');
    expect(await chat.tap('1.')).toContain('3 detergentes · Mercado Exemplo');
    expect(chat.last?.text).toContain('Não mexe no estoque');
  });

  it('mais de 9 parecidos: os 9 primeiros, e pede mais do nome', async () => {
    const chat = new ChatScene();
    chat.entry.supplies = Array.from({ length: 12 }, (_, i) => ({
      id: i + 1,
      name: `Molho ${i + 1}`,
      countUnit: 'un',
      packages: [],
    }));
    expect(await chat.say('gasto molho 35')).toContain('escreva mais do nome');
    expect(chat.titles()).toHaveLength(10);
  });
});

describe('quantidade da compra', () => {
  it('embalagem que o insumo não tem: diz quais valem', async () => {
    const chat = new ChatScene();
    expect(await chat.say('comprei 2 fardos refrigerante 2 l 90')).toBe(
      'Refrigerante 2 L não tem a embalagem "fardos". Mande em caixas ou un, como 2 caixas.\n\nQuantos vieram, em qual lugar e qual é o tipo do gasto?\nPode ser em caixas ou un, como 2 caixas.',
    );
    expect(await chat.say('muitas')).toContain('Não entendi "muitas"');
    expect(await chat.say('0')).toContain('maior que zero');
    expect(await chat.say('2 caixas')).toBe(
      'Em qual lugar e qual é o tipo do gasto?',
    );
  });

  it('peso com vírgula e em gramas', async () => {
    const chat = new ChatScene();
    await chat.say('comprei 1,5 kg de bacon 45');
    expect(chat.drafts.rows[0].details.lines[0].quantity).toBe('1.5');
    await chat.say('comprei 500 g de bacon 20');
    expect(chat.drafts.rows[1].details.lines[0].quantity).toBe('0.5');
  });

  it('"quantidade" escrita: muda a compra; no gasto sem estoque, avisa', async () => {
    const chat = await withHistory();
    await chat.say('comprei 2 pacotes pão de hambúrguer 35 na Padaria Exemplo');
    expect(await chat.say('quantidade 3 pacotes')).toContain('(+36)');
    await chat.tap('Cancelar');
    await chat.say('gasto gelo 20 no Mercado Exemplo');
    expect(await chat.say('quantidade 3')).toContain('Nenhum item daqui');
  });

  it('corrigir a quantidade e trocar o item', async () => {
    const chat = await withHistory();
    await chat.say('comprei 2 pacotes pão de hambúrguer 35 na Padaria Exemplo');
    await chat.tap('Corrigir');
    expect(chat.titles()).toContain('Quantidade');
    await chat.tap('Quantidade');
    expect(await chat.say('3')).toContain('Estoque: 10 → 13 un (+3)');
    await chat.tap('Corrigir');
    await chat.tap('Item');
    expect(await chat.say('pão de hot dog')).toContain(
      'Estoque: 5 → 8 un (+3)',
    );
  });
});

describe('mudanças entre o resumo e o Confirmar', () => {
  it('o saldo mudou: grava assim mesmo, porque a compra soma', async () => {
    const chat = await withHistory();
    await chat.say('comprei 2 pacotes pão de hambúrguer 35 na Padaria Exemplo');
    chat.balance.quantities.set(10, '3');
    expect(await chat.tap('Confirmar')).toContain('+24 un');
  });

  it('insumo que saiu do controle depois da lista: avisa e não escolhe', async () => {
    const chat = new ChatScene();
    await chat.say('gasto pão 35');
    const { id } = chat.option('Pão de hambúrguer');
    chat.entry.supplies = chat.entry.supplies.filter((s) => s.id !== 10);
    expect(await chat.press(id)).toContain('não tem mais controle de estoque');
  });
});
