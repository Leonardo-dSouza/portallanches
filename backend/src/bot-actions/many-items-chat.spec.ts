import { ChatScene } from './expense-chat-fakes.fixture.js';

const THREE = 'comprei 6 coca 2L, 8 de 1L e 9 de 200ml no Mercado Exemplo';

/** Escolhe o primeiro tipo quando ele é perguntado. */
async function withType(chat: ChatScene): Promise<string> {
  if (chat.last?.text.includes('tipo do gasto')) await chat.tap('1.');
  return chat.last?.text ?? '';
}

describe('compra de vários itens', () => {
  it('pergunta só o valor e mostra linha por linha', async () => {
    const chat = new ChatScene();
    expect(await chat.say(THREE)).toBe(
      'Quanto foi no total e qual é o tipo do gasto?',
    );
    await chat.say('60, 56, 27');
    expect(await withType(chat)).toBe(
      [
        'Confira a compra:',
        'Mercado Exemplo',
        '1. Coca-Cola 2L: R$ 60,00 · estoque 4 → 10 un',
        '2. Coca-Cola 1L: R$ 56,00 · estoque 2 → 10 un',
        '3. Coca-Cola 200ml: R$ 27,00 · estoque 0 → 9 un',
        'Pago: R$ 143,00 (sem desconto)',
        'Tipo: Mercadoria · Noite: hoje (30/12)',
        'Gastos da noite: R$ 120,00 → R$ 263,00',
        '',
        'Posso gravar e adicionar no estoque?',
      ].join('\n'),
    );
    expect(await chat.tap('Confirmar')).toBe(
      'Pronto! Gasto #153 gravado: 3 itens, R$ 143,00. Estoque atualizado.',
    );
    const [saved] = chat.entry.created;
    expect(
      saved.items.map(({ supplyId, amount }) => [supplyId, amount]),
    ).toEqual([
      [21, '60.00'],
      [22, '56.00'],
      [23, '27.00'],
    ]);
    expect(saved.description).toBe(
      'Coca-Cola 2L, Coca-Cola 1L, Coca-Cola 200ml · Mercado Exemplo',
    );
  });

  it.each(['60 56 27', '60,56,27', 'R$ 60, R$ 56, R$ 27', '60, 56 e 27'])(
    'valores em outra forma: %s',
    async (answer) => {
      const chat = new ChatScene();
      await chat.say(THREE);
      await chat.say(answer);
      expect(chat.drafts.rows[0].details.amount).toBe('143.00');
    },
  );

  it('número errado de valores: diz quantos vieram e pergunta de novo', async () => {
    const chat = new ChatScene();
    await chat.say(THREE);
    expect(await chat.say('60, 56')).toContain(
      'Recebi 2 valores para 3 itens.',
    );
    expect(await chat.say('60, 0, 27')).toContain('maior que zero');
    await chat.say('143');
    expect(await withType(chat)).toContain('é estimado');
  });

  it('só o total: as linhas vão sem valor, e a tela estima', async () => {
    const chat = new ChatScene();
    await chat.say(`${THREE} 143`);
    const text = await withType(chat);
    expect(text).toContain('1. Coca-Cola 2L · estoque 4 → 10 un');
    expect(text).toContain(
      'O valor de cada item é estimado. Confira depois no sistema.',
    );
    await chat.tap('Confirmar');
    expect(chat.entry.created[0].items.map(({ amount }) => amount)).toEqual([
      null,
      null,
      null,
    ]);
  });

  it('desconto é repartido entre os itens', async () => {
    const chat = new ChatScene();
    await chat.say(
      'comprei 6 coca 2L por 60, 8 de 1L por 20 no Mercado Exemplo desconto 10',
    );
    await withType(chat);
    await chat.tap('Confirmar');
    const [saved] = chat.entry.created;
    expect(saved.amount).toBe('70.00');
    expect(saved.items.map(({ amount }) => amount)).toEqual(['52.50', '17.50']);
  });

  it('o mesmo insumo em duas linhas: o saldo acumula', async () => {
    const chat = new ChatScene();
    await chat.say(
      'comprei 6 coca 2L por 60, 2 coca 2L por 20 no Mercado Exemplo',
    );
    const text = await withType(chat);
    expect(text).toContain('1. Coca-Cola 2L: R$ 60,00 · estoque 4 → 10 un');
    expect(text).toContain('2. Coca-Cola 2L: R$ 20,00 · estoque 10 → 12 un');
  });
});

describe('dúvida em vários itens', () => {
  it('uma pergunta por vez, sem perder os outros', async () => {
    const chat = new ChatScene();
    expect(
      await chat.say(
        'comprei 6 coca 2L, 2 pão, 4 coca e 3 detergente 150 no Mercado Exemplo',
      ),
    ).toBe('Qual deles é "pão"?');
    expect(await chat.tap('Pão de hot dog')).toBe('Qual tamanho de "coca"?');
    await chat.tap('Coca-Cola 1L');
    const text = await withType(chat);
    expect(text).toContain('2. Pão de hot dog · estoque 5 → 7 un');
    expect(text).toContain('3. Coca-Cola 1L · estoque 2 → 6 un');
    expect(text).toContain('4. 3 detergente · só o gasto');
  });

  it('falta a quantidade de um: diz de qual', async () => {
    const chat = new ChatScene();
    expect(await chat.say('comprei coca 2L, 8 de 1L 90')).toBe(
      'Quantos vieram de Coca-Cola 2L, em qual lugar e qual é o tipo do gasto?\nPode ser em fardos ou un, como 2 fardos.',
    );
  });

  it('um insumo só no meio de outros: pede o valor de cada, para o custo não sair errado', async () => {
    const chat = new ChatScene();
    expect(
      await chat.say('comprei 6 coca 2L, 3 detergente 70 no Mercado Exemplo'),
    ).toBe(
      'Quanto foi cada item (na ordem) e qual é o tipo do gasto?\nExemplo: 60, 56',
    );
    expect(await chat.say('70')).toContain('Quanto foi cada item');
    await chat.say('60, 10');
    await withType(chat);
    await chat.tap('Confirmar');
    expect(chat.entry.created[0]).toMatchObject({
      amount: '70.00',
      items: [{ supplyId: 21, amount: '60.00' }],
    });
  });

  it('nenhum insumo: um gasto só, sem estoque', async () => {
    const chat = new ChatScene();
    await chat.say('gasto gelo 20, carvão 15 no Mercado Exemplo');
    const text = await withType(chat);
    expect(text).toContain('Confira o gasto:');
    expect(text).toContain('2. carvão: R$ 15,00 · só o gasto');
    expect(await chat.tap('Confirmar')).toBe(
      'Pronto! Gasto #153 gravado: 2 itens, R$ 35,00.',
    );
  });
});

describe('correção de vários itens', () => {
  async function summarized(): Promise<ChatScene> {
    const chat = new ChatScene();
    await chat.say(
      'comprei 6 coca 2L por 60, 8 de 1L por 56, 3 detergente por 10 no Mercado Exemplo',
    );
    await withType(chat);
    return chat;
  }

  it('troca o item de uma linha', async () => {
    const chat = await summarized();
    await chat.tap('Corrigir');
    expect(await chat.tap('Item')).toBe('Em qual item?');
    expect(chat.titles()).toEqual([
      '1. Coca-Cola 2L',
      '2. Coca-Cola 1L',
      '3. 3 detergente',
    ]);
    expect(await chat.tap('2.')).toContain('no lugar de "Coca-Cola 1L"');
    expect(await chat.say('4 coca 200ml')).toContain(
      '2. Coca-Cola 200ml: R$ 56,00 · estoque 0 → 4 un',
    );
  });

  it('tira uma linha, e o total cai junto', async () => {
    const chat = await summarized();
    await chat.tap('Corrigir');
    await chat.tap('Item');
    await chat.tap('3.');
    const text = await chat.say('tirar');
    expect(text).not.toContain('detergente');
    expect(text).toContain('Pago: R$ 116,00 (era R$ 126,00)');
  });

  it('a quantidade só pergunta das linhas de estoque', async () => {
    const chat = await summarized();
    await chat.tap('Corrigir');
    await chat.tap('Quantidade');
    expect(chat.titles()).toEqual(['1. Coca-Cola 2L', '2. Coca-Cola 1L']);
    await chat.tap('1.');
    expect(await chat.say('2 fardos')).toContain('estoque 4 → 16 un');
  });

  it('"quantidade 2" escrito pergunta de qual item, em vez de mudar o primeiro', async () => {
    const chat = await summarized();
    expect(await chat.say('quantidade 2')).toBe('Em qual item?');
    expect(chat.drafts.rows[0].details.lines[0].quantity).toBe('6');
  });

  it('linha que não existe volta ao "O que eu preciso corrigir?"', async () => {
    const chat = await summarized();
    const id = chat.option('Confirmar').id.replace('confirmar', 'linha');
    expect(await chat.press(`${id}:item.9`)).toBe('O que eu preciso corrigir?');
  });
});
