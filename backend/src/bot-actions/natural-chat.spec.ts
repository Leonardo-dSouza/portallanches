import { ChatScene } from './expense-chat-fakes.fixture.js';

/** Já houve uma compra de Coca-Cola 2L: o tipo vem dela. */
async function withCokeHistory(supplyId = 21): Promise<ChatScene> {
  const chat = new ChatScene();
  chat.entry.created.push({
    userId: 1,
    expenseTypeId: 1,
    description: 'Coca-Cola 2L · Mercado Exemplo',
    amount: '50.00',
    items: [{ supplyId, typedAmount: '6', packageName: null, amount: '50.00' }],
    businessDate: '2026-12-10',
  });
  return chat;
}

const SUMMARY = [
  'Confira a compra:',
  'Coca-Cola 2L · mercado exemplo',
  'Pago: R$ 69,00 (sem desconto)',
  'Tipo: Mercadoria · Noite: hoje (30/12)',
  'Gastos da noite: R$ 120,00 → R$ 189,00',
  'Estoque: 4 → 10 un (+6)',
  '',
  'Posso gravar e adicionar no estoque?',
].join('\n');

describe('a conversa que o usuário pediu', () => {
  it('uma pergunta com tudo, uma resposta com tudo, e "sim"', async () => {
    const chat = await withCokeHistory();
    expect(await chat.say('comprei 6 cocas')).toBe(
      'Quanto foi, qual tamanho e em qual lugar?',
    );
    expect(chat.titles()).toEqual([
      'Coca-Cola 2L',
      'Coca-Cola 1L',
      'Coca-Cola 200ml',
      'Coca-Cola 600ml',
      'Coca-Cola Zero 600ml',
      'Outro, só o gasto',
    ]);
    expect(await chat.say('69 reais, de 2l e no mercado exemplo')).toBe(
      SUMMARY,
    );
    expect(chat.titles()).toEqual(['Confirmar', 'Corrigir', 'Cancelar']);
    expect(await chat.say('sim')).toBe(
      'Pronto! Gasto #154 gravado: R$ 69,00. Estoque: Coca-Cola 2L, +6 un.',
    );
    expect(chat.entry.created).toHaveLength(2);
  });

  it.each([
    'no mercado exemplo, de 2l, 69 reais',
    'de 2l no mercado exemplo 69',
    'de 2 litros, foi R$ 69,00 no mercado exemplo',
    'paguei 69 reais, de 2l e no mercado exemplo',
    'paguei 69 no mercado exemplo, a de 2l',
    '69, 2l, mercado exemplo',
    'custou 69 a de 2 no mercado exemplo',
    'coca 2l, 69 reais no total, na mercado exemplo',
    '69 reais no pix, de 2l, no mercado exemplo',
    'comprei no mercado exemplo, de 2l por 69',
  ])('em qualquer ordem: "%s"', async (answer) => {
    const chat = await withCokeHistory();
    await chat.say('comprei 6 cocas');
    expect(await chat.say(answer)).toBe(SUMMARY);
  });

  it('em pedaços: guarda o que entendeu e pergunta só o resto', async () => {
    const chat = await withCokeHistory();
    await chat.say('comprei 6 cocas');
    expect(await chat.say('69 reais')).toBe('Qual tamanho e em qual lugar?');
    expect(await chat.say('no mercado exemplo')).toBe('Qual tamanho?');
    expect(await chat.say('de 2l')).toBe(SUMMARY);
  });

  it('tocar na lista também vale, e o resto continua na pergunta', async () => {
    const chat = await withCokeHistory();
    await chat.say('comprei 6 cocas');
    expect(await chat.tap('Coca-Cola 2L')).toBe('Quanto foi e em qual lugar?');
    expect(chat.titles()).toEqual(['Mercado Exemplo', 'Pular']);
    expect(await chat.say('69 no mercado exemplo')).toBe(SUMMARY);
  });

  it('não repete o que já foi dito', async () => {
    const chat = await withCokeHistory();
    expect(await chat.say('comprei 6 cocas 69 no mercado exemplo')).toBe(
      'Qual tamanho?',
    );
    expect(await chat.say('comprei cocas 2l no mercado exemplo')).toBe(
      'Quanto foi e quantos vieram?\nPode ser em fardos ou un, como 2 fardos.',
    );
    expect(await chat.say('2 fardos, 69 reais')).toContain('4 → 16 un');
  });

  it('dois tamanhos iguais: a lista encurta e a palavra que falta decide', async () => {
    const chat = await withCokeHistory(25);
    await chat.say('comprei 6 cocas 30 no mercado exemplo');
    expect(await chat.say('600ml')).toBe('Qual deles é "cocas 600ml"?');
    expect(chat.titles()).toEqual([
      'Coca-Cola 600ml',
      'Coca-Cola Zero 600ml',
      'Outro, só o gasto',
    ]);
    expect(await chat.say('a zero')).toContain('Coca-Cola Zero 600ml ·');
  });

  it('genérico abre os insumos específicos, com a pergunta inteira', async () => {
    const chat = new ChatScene();
    expect(await chat.say('gasto pão 35')).toBe(
      'Qual deles é "pão", quantos vieram e em qual lugar?',
    );
    expect(chat.titles()).toContain('Pão de hot dog');
    expect(await chat.say('de hot dog, 2 pacotes, na padaria exemplo')).toBe(
      'Qual é o tipo do gasto?',
    );
    expect(await chat.say('mercadoria')).toContain('Estoque: 5 → 25 un (+20)');
  });
});

describe('não adivinha', () => {
  async function asking(text = 'comprei 6 cocas'): Promise<ChatScene> {
    const chat = await withCokeHistory();
    await chat.say(text);
    return chat;
  }

  it.each([
    ['vinte', 'Não entendi "vinte".'],
    ['sim', 'Não entendi "sim".'],
    ['a grande', 'Não entendi "grande".'],
    [
      '11 reais cada',
      'Preciso do total que foi pago, e não do preço de cada um.',
    ],
    ['69 reais ou 70 reais', 'Vi mais de um valor. Qual foi o total?'],
    ['de 3l', 'Não achei de 3l no estoque.'],
    ['0 reais', 'O valor precisa ser maior que zero.'],
  ])('"%s": avisa e pergunta tudo de novo', async (answer, problem) => {
    const chat = await asking();
    expect(await chat.say(answer)).toBe(
      `${problem}\n\nQuanto foi, qual tamanho e em qual lugar?`,
    );
    expect(chat.drafts.rows[0].details).toMatchObject({
      amount: null,
      place: null,
      lines: [{ quantity: '6', supply: null }],
    });
  });

  it('número que pode ser valor ou quantidade: guarda o resto e pergunta', async () => {
    const chat = await asking('comprei cocas');
    expect(await chat.say('12, de 2l, no mercado exemplo')).toBe(
      'Não sei se 12 é o valor ou a quantidade. Escreva como 35 reais ou 6 un.\n\nQuanto foi e quantos vieram?\nPode ser em fardos ou un, como 2 fardos.',
    );
    expect(await chat.say('69 reais e foram 12')).toContain('4 → 16 un');
  });

  it('entende uma parte e avisa da outra', async () => {
    const chat = await asking();
    expect(await chat.say('69 reais, a grande, no mercado exemplo')).toBe(
      'Não entendi "grande".\n\nQual tamanho?',
    );
  });

  it('embalagem que não existe não apaga o resto', async () => {
    const chat = await asking('comprei cocas 2l');
    expect(await chat.say('3 caixas, 69 reais, no mercado exemplo')).toBe(
      'Coca-Cola 2L não tem a embalagem "caixas". Mande em fardos ou un, como 2 fardos.\n\nQuantos vieram?\nPode ser em fardos ou un, como 2 fardos.',
    );
  });

  it('pergunta e cupom colado não são resposta', async () => {
    const chat = await asking();
    for (const text of ['quanto vendi hoje', 'qual o estoque?', '1'.repeat(44)])
      expect(await chat.say(text)).toBe('');
    expect(await chat.say('de 2l')).toBe('Quanto foi e em qual lugar?');
  });
});

describe('"sim" e "não"', () => {
  const COMPLETE = 'comprei 6 coca 2l por 69 no mercado exemplo';

  async function summarized(): Promise<ChatScene> {
    const chat = await withCokeHistory();
    expect(await chat.say(COMPLETE)).toBe(SUMMARY);
    return chat;
  }
  const savedBy = (chat: ChatScene) => chat.entry.created.length - 1;

  it.each([
    'sim',
    'Sim!',
    'pode',
    'pode sim',
    'isso',
    'isso mesmo',
    'ok',
    'sim, pode gravar',
  ])('"%s" grava', async (text) => {
    const chat = await summarized();
    expect(await chat.say(text)).toContain('Gasto #154 gravado');
    expect(chat.logged.at(-1)).toMatchObject({ action: 'expense' });
  });

  it('"não" pergunta o que corrigir; não cancela nem grava', async () => {
    const chat = await summarized();
    expect(await chat.say('não')).toBe('O que eu preciso corrigir?');
    expect(chat.drafts.rows[0].status).toBe('OPEN');
    const amount = chat.option('Valor').id;
    expect(await chat.say('sim')).toBe('');
    await chat.press(amount);
    expect(await chat.say('70')).toContain('Pago: R$ 70,00 (era R$ 69,00)');
    expect(await chat.say('sim')).toContain('gravado');
  });

  it.each([
    'sim, quanto vendi hoje',
    'pode ser amanhã',
    'ok obrigado pela ajuda',
    'não vendeu coca',
  ])('"%s" não é um sim nem um não', async (text) => {
    const chat = await summarized();
    expect(await chat.say(text)).toBe('');
    expect(savedBy(chat)).toBe(0);
  });

  it('dois lançamentos abertos: não grava nenhum', async () => {
    const chat = await summarized();
    await chat.say(COMPLETE);
    expect(await chat.say('sim')).toBe('');
    expect(await chat.say('não')).toBe('');
    expect(savedBy(chat)).toBe(0);
  });

  it('nota aberta também conta', async () => {
    const chat = await summarized();
    chat.moment.openInvoices = 1;
    expect(await chat.say('sim')).toBe('');
    expect(savedBy(chat)).toBe(0);
  });

  it('resumo antigo: depois de 10 minutos só o botão grava', async () => {
    const chat = await summarized();
    const confirm = chat.option('Confirmar').id;
    chat.waitMinutes(11);
    expect(await chat.say('sim')).toBe('');
    expect(savedBy(chat)).toBe(0);
    expect(await chat.press(confirm)).toContain('gravado');
  });

  it('corrigido: vale o resumo novo, que foi o último a aparecer', async () => {
    const chat = await summarized();
    await chat.say('valor 80');
    await chat.say('sim');
    expect(chat.entry.created.at(-1)?.amount).toBe('80.00');
  });

  it('com a correção pela metade, "sim" não grava', async () => {
    const chat = await summarized();
    await chat.tap('Corrigir');
    await chat.tap('Valor');
    expect(await chat.say('sim')).toContain('Não entendi "sim"');
    expect(savedBy(chat)).toBe(0);
  });

  it.each([
    ['uma pergunta', (chat: ChatScene) => chat.say('quanto vendi hoje')],
    ['o menu', (chat: ChatScene) => chat.say('oi')],
    [
      'uma consulta do menu',
      (chat: ChatScene) => chat.press('acao:menu:0:0:vendas'),
    ],
    ['uma foto', (chat: ChatScene) => chat.lookAway()],
  ])('depois de %s, "sim" é resposta a outra coisa', async (_name, turn) => {
    const chat = await summarized();
    const confirm = chat.option('Confirmar').id;
    await turn(chat);
    expect(await chat.say('sim')).toBe('');
    expect(savedBy(chat)).toBe(0);
    expect(await chat.press(confirm)).toContain('gravado');
  });

  it('gravado o segundo, "sim" não grava o primeiro', async () => {
    const chat = await summarized();
    await chat.say(COMPLETE);
    await chat.tap('Confirmar');
    expect(await chat.say('sim')).toBe('');
    expect(savedBy(chat)).toBe(1);
  });

  it('dois "sim" ao mesmo tempo: um gasto só', async () => {
    const chat = await summarized();
    await Promise.all([chat.say('sim'), chat.say('sim')]);
    expect(savedBy(chat)).toBe(1);
  });

  it('noite fechada depois do resumo: avisa, e o "sim" seguinte grava', async () => {
    const chat = await summarized();
    chat.entry.current = { ...chat.entry.current, closed: true };
    expect(await chat.say('sim')).toContain('fechada depois do resumo');
    expect(savedBy(chat)).toBe(0);
    expect(await chat.say('sim')).toContain('gravado');
  });

  it('sem estoque, a pergunta é só "Posso gravar?"', async () => {
    const chat = new ChatScene();
    await chat.say('gasto conserto da chapa 180 na Oficina Exemplo');
    expect(await chat.tap('2.')).toMatch(
      /Não mexe no estoque\n\nPosso gravar\?$/,
    );
  });
});

describe('do menu e do começo em branco', () => {
  it('"6 cocas" depois do menu: 6 é a quantidade, e não o valor', async () => {
    const chat = await withCokeHistory();
    await chat.press('acao:menu:0:0:gasto');
    expect(await chat.say('6 cocas')).toBe(
      'Quanto foi, qual tamanho e em qual lugar?',
    );
  });

  it('só o valor primeiro: guarda e pergunta o que foi', async () => {
    const chat = await withCokeHistory();
    await chat.press('acao:menu:0:0:gasto');
    expect(await chat.say('69 reais')).toBe('O que foi e em qual lugar?');
    expect(await chat.say('6 coca 2l no mercado exemplo')).toBe(SUMMARY);
  });
});

describe('pergunta da nota e do lançamento abertas juntas', () => {
  const asking = async () => {
    const chat = new ChatScene();
    chat.moment.openInvoices = 1;
    expect(await chat.say('gasto gelo 20')).toContain('lugar');
    return chat;
  };

  it('a nota perguntou por último: o nome do insumo não vira lugar', async () => {
    const chat = await asking();
    chat.moment.invoiceAskedUntil = new Date(
      chat.now.getTime() + 11 * 60 * 1000,
    ).toISOString();
    expect(await chat.say('água com gás')).toBe('');
  });

  it('o lançamento perguntou por último: a resposta é dele', async () => {
    const chat = await asking();
    chat.moment.invoiceAskedUntil = new Date(
      chat.now.getTime() + 5 * 60 * 1000,
    ).toISOString();
    expect(await chat.say('Mercado Exemplo')).not.toBe('');
  });
});
