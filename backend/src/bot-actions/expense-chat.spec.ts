import {
  ForbiddenException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  ChatScene,
  OTHER_USER,
  TONIGHT,
  USER,
} from './expense-chat-fakes.fixture.js';

/** Um conserto já lançado, para o tipo e o lugar virem do histórico. */
async function withHistory(): Promise<ChatScene> {
  const chat = new ChatScene();
  chat.entry.created.push({
    userId: 1,
    expenseTypeId: 2,
    description: 'Conserto da chapa · Oficina Exemplo',
    amount: '50.00',
    items: [],
    businessDate: '2026-12-10',
  });
  return chat;
}

const COMPLETE = 'gasto conserto da chapa 180 na Oficina Exemplo desconto 20';

describe('gasto numa mensagem', () => {
  it('mostra o resumo sem perguntar e grava com um toque', async () => {
    const chat = await withHistory();
    expect(await chat.say(COMPLETE)).toBe(
      [
        'Confira o gasto:',
        'Conserto da chapa · Oficina Exemplo',
        'Valor R$ 180,00 · desconto R$ 20,00',
        'Pago: R$ 160,00',
        'Tipo: Manutenção · Noite: hoje (30/12)',
        'Gastos da noite: R$ 120,00 → R$ 280,00',
        'Não mexe no estoque',
        '',
        'Posso gravar?',
      ].join('\n'),
    );
    expect(chat.titles()).toEqual(['Confirmar', 'Corrigir', 'Cancelar']);
    expect(chat.entry.created).toHaveLength(1);

    expect(await chat.tap('Confirmar')).toBe(
      'Pronto! Gasto #154 gravado: Conserto da chapa, R$ 160,00.',
    );
    expect(chat.entry.created.at(-1)).toEqual({
      userId: 1,
      expenseTypeId: 2,
      description:
        'Conserto da chapa · Oficina Exemplo · desconto R$ 20,00 de R$ 180,00',
      amount: '160.00',
      items: [],
      businessDate: TONIGHT,
    });
  });

  it('"paguei" mostra o valor cheio e grava o que saiu do bolso', async () => {
    const chat = await withHistory();
    const text = await chat.say(
      'paguei 80 conserto da chapa na Oficina Exemplo desconto 10',
    );
    expect(text).toContain('Valor R$ 90,00 · desconto R$ 10,00');
    expect(text).toContain('Pago: R$ 80,00');
    await chat.tap('Confirmar');
    expect(chat.entry.created.at(-1)?.amount).toBe('80.00');
  });

  it.each([
    ['gasto gelo 0', 'maior que zero'],
    ['gasto gelo 35 desconto 100', 'menor que R$ 35,00'],
    ['gasto gelo 20 dia 31/02', 'Esse dia não existe'],
  ])('%s: diz o motivo e não abre nada', async (text, reason) => {
    const chat = new ChatScene();
    expect(await chat.say(text)).toContain(reason);
    expect(chat.drafts.rows).toEqual([]);
  });
});

describe('perguntas do gasto', () => {
  it('uma pergunta só, com a lista dos tipos; cada resposta tira o que já foi dito', async () => {
    const chat = new ChatScene();
    expect(await chat.say('gasto gelo')).toBe(
      'Quanto foi, em qual lugar e qual é o tipo do gasto?',
    );
    expect(await chat.say('R$ 20')).toBe(
      'Em qual lugar e qual é o tipo do gasto?',
    );
    expect(chat.titles()).toEqual(['1. Mercadoria', '2. Manutenção', '3. Gás']);
    expect(await chat.tap('1.')).toBe('Em qual lugar?');
    expect(chat.titles()).toEqual(['Pular']);
    expect(await chat.tap('Pular')).toContain('Pago: R$ 20,00 (sem desconto)');
    expect(chat.last?.text).toContain('\nGelo\n');
  });

  it('o lugar da última vez vira botão', async () => {
    const chat = await withHistory();
    await chat.say('gasto conserto da chapa 90');
    expect(chat.titles()).toEqual(['Oficina Exemplo', 'Pular']);
    expect(await chat.tap('Oficina')).toContain('· Oficina Exemplo\n');
  });

  it.each([
    ['Padaria Exemplo', 'Padaria Exemplo', null],
    ['na Padaria Exemplo, desconto 5', 'Padaria Exemplo', '5.00'],
    ['não', null, null],
  ])('lugar e desconto: "%s"', async (answer, place, discount) => {
    const chat = await withHistory();
    await chat.say('gasto conserto da chapa 90');
    expect(await chat.say(answer)).toContain('Confira o gasto:');
    expect(chat.drafts.rows[0].details).toMatchObject({ place, discount });
  });

  it('"desconto 5" com o lugar em pergunta: guarda e continua perguntando o lugar', async () => {
    const chat = await withHistory();
    await chat.say('gasto conserto da chapa 90');
    expect(await chat.say('desconto 5')).toBe('Em qual lugar?');
    expect(await chat.say('Padaria Exemplo')).toContain('Pago: R$ 85,00');
  });

  it('resposta que não serve repete a pergunta com o motivo', async () => {
    const chat = new ChatScene();
    await chat.say('gasto gelo');
    expect(await chat.say('vinte')).toBe(
      'Não entendi "vinte".\n\nQuanto foi, em qual lugar e qual é o tipo do gasto?',
    );
    expect(await chat.say('20')).toBe(
      'Em qual lugar e qual é o tipo do gasto?',
    );
  });

  it('pergunta com "?" e texto de nota seguem o caminho de sempre', async () => {
    const chat = new ChatScene();
    await chat.say('gasto gelo 20');
    for (const text of [
      'quanto vendi hoje?',
      'quanto vendi hoje',
      'qual o estoque de coca',
      'vendas de hoje',
      'lucro da semana',
      'linha 1\nlinha 2\nlinha 3\nlinha 4\nlinha 5',
      '1'.repeat(44),
    ])
      expect(await chat.say(text)).toBe('');
    expect(await chat.say('1')).toBe('Em qual lugar?');
  });

  it('a resposta escrita vale por 10 minutos; o botão, enquanto o rascunho existir', async () => {
    const chat = new ChatScene();
    await chat.say('gasto gelo 20');
    const type = chat.option('1.').id;
    chat.waitMinutes(11);
    expect(await chat.say('1')).toBe('');
    expect(await chat.press(type)).toBe('Em qual lugar?');
  });

  it('só o valor e o lugar: pergunta o que foi e aproveita o resto', async () => {
    const chat = new ChatScene();
    expect(await chat.say('gastei 35 no Mercado Exemplo')).toBe('O que foi?');
    await chat.say('gelo');
    await chat.tap('1.');
    expect(chat.last?.text).toContain('Gelo · Mercado Exemplo\nPago: R$ 35,00');
  });

  it('com a cota acabando, não pergunta o lugar', async () => {
    const chat = await withHistory();
    chat.moment.sparing = true;
    expect(await chat.say('gasto conserto da chapa 90')).toContain(
      'Posso gravar?',
    );
  });

  it('mais de 10 tipos vêm em páginas', async () => {
    const chat = new ChatScene();
    chat.entry.types = Array.from({ length: 21 }, (_, i) => ({
      id: i + 1,
      name: `Tipo número ${i + 1} de nome comprido`,
    }));
    await chat.say('gasto gelo 20 no Mercado Exemplo');
    expect(chat.titles()).toHaveLength(10);
    await chat.tap('Mais tipos');
    expect(chat.titles()[0]).toMatch(/^10\. Tipo número 10 de n…$/);
    await chat.tap('Mais tipos');
    expect(chat.titles()).toHaveLength(3);
    await chat.tap('21.');
    expect(chat.drafts.rows[0].details.expenseTypeId).toBe(21);
  });
});

describe('correção e cancelamento', () => {
  it('Corrigir, Desconto: mostra o pago de antes', async () => {
    const chat = await withHistory();
    await chat.say('gasto conserto da chapa 35 na Oficina Exemplo');
    expect(await chat.tap('Corrigir')).toBe('O que eu preciso corrigir?');
    expect(chat.titles()).toEqual([
      'Item',
      'Valor',
      'Desconto',
      'Lugar',
      'Tipo',
      'Noite',
    ]);
    expect(await chat.tap('Desconto')).toContain('De quanto foi o desconto?');
    const text = await chat.say('5');
    expect(text).toContain('Corrigi. Confira de novo:');
    expect(text).toContain('Pago: R$ 30,00 (era R$ 35,00)');
  });

  it.each([
    ['valor 38,50', 'Pago: R$ 18,50 (era R$ 160,00)'],
    ['desconto 0', 'Pago: R$ 180,00 (era R$ 160,00)'],
    ['lugar Mercado Novo', 'Conserto da chapa · Mercado Novo'],
    ['tipo 3', 'Tipo: Gás'],
    ['dia 29/12', 'Noite: 29/12'],
    ['dia 31/12', 'Noite: 31/12/2025'],
  ])('escrito direto: %s', async (edit, expected) => {
    const chat = await withHistory();
    await chat.say(COMPLETE);
    expect(await chat.say(edit)).toContain(expected);
  });

  it('Item e Noite pelo botão', async () => {
    const chat = await withHistory();
    await chat.say(COMPLETE);
    await chat.tap('Corrigir');
    await chat.tap('Item');
    expect(await chat.say('troca da mangueira')).toContain(
      'Troca da mangueira · Oficina Exemplo',
    );
    await chat.tap('Corrigir');
    await chat.tap('Noite');
    expect(await chat.say('amanhã')).toContain('Esse dia não existe');
    expect(await chat.say('29/12')).toContain('Noite: 29/12');
  });

  it('`tipo` sozinho mostra a lista; número fora dela é recusado', async () => {
    const chat = await withHistory();
    await chat.say(COMPLETE);
    expect(await chat.say('tipo')).toContain('Qual é o tipo do gasto?');
    expect(await chat.say('9')).toContain('Não achei o tipo "9"');
    expect(await chat.say('gás')).toContain('Tipo: Gás');
  });

  it('cancelar não grava nada, e o botão velho diz que foi cancelado', async () => {
    const chat = await withHistory();
    await chat.say(COMPLETE);
    const confirm = chat.option('Confirmar').id;
    expect(await chat.tap('Cancelar')).toBe(
      'Certo, cancelei. Nada foi gravado.',
    );
    expect(await chat.press(confirm)).toContain('já foi cancelado');
    expect(chat.entry.created).toHaveLength(1);
  });
});

describe('uma vez só', () => {
  it('toque repetido diz qual gasto já foi gravado', async () => {
    const chat = await withHistory();
    await chat.say(COMPLETE);
    const confirm = chat.option('Confirmar').id;
    await chat.press(confirm);
    expect(await chat.press(confirm)).toBe('Já estava gravado: gasto #154.');
    expect(chat.entry.created).toHaveLength(2);
  });

  it('dois Confirmar ao mesmo tempo: um gasto só', async () => {
    const chat = await withHistory();
    await chat.say(COMPLETE);
    const { id } = chat.option('Confirmar');
    const replies = await Promise.all([
      chat.actions.button(USER, id, chat.moment),
      chat.actions.button(USER, id, chat.moment),
    ]);
    expect(replies).toMatchObject([
      { text: 'Pronto! Gasto #154 gravado: Conserto da chapa, R$ 160,00.' },
      { text: 'Já estava gravado: gasto #154.' },
    ]);
    expect(chat.entry.created).toHaveLength(2);
  });

  it('botão de resumo já corrigido não grava e mostra o atual', async () => {
    const chat = await withHistory();
    await chat.say(COMPLETE);
    const old = chat.option('Confirmar').id;
    await chat.say('valor 200');
    const text = await chat.press(old);
    expect(text).toContain('Esse botão era de um resumo antigo');
    expect(text).toContain('Pago: R$ 180,00');
    expect(chat.entry.created).toHaveLength(1);
  });

  it('corrigido enquanto gravava: nada é gravado', async () => {
    const chat = await withHistory();
    await chat.say(COMPLETE);
    chat.entry.beforeSaved = async () => {
      const [draft] = await chat.drafts.listOpen(1);
      await chat.drafts.save(draft, draft.details);
    };
    expect(await chat.tap('Confirmar')).toContain('resumo antigo');
    expect(chat.entry.created).toHaveLength(1);
  });

  it('rascunho de outra pessoa e rascunho vencido não gravam', async () => {
    const chat = await withHistory();
    await chat.say(COMPLETE);
    const confirm = chat.option('Confirmar').id;
    expect(await chat.press(confirm, OTHER_USER)).toContain('venceu');
    chat.waitMinutes(24 * 60 + 1);
    expect(await chat.press(confirm)).toBe(
      'Esse lançamento venceu. Mande de novo.',
    );
    expect(chat.entry.created).toHaveLength(1);
  });
});

describe('noite do gasto', () => {
  it.each([
    ['ontem', 'Noite: 29/12', '2026-12-29'],
    ['hoje', 'Noite: hoje (30/12)', TONIGHT],
  ])(
    '"%s" solto escolhe a noite e sai do nome do item',
    async (word, label, date) => {
      const chat = await withHistory();
      const text = await chat.say(`${COMPLETE} ${word}`);
      expect(text).toContain('Conserto da chapa · Oficina Exemplo');
      expect(text).toContain(label);
      await chat.tap('Confirmar');
      expect(chat.entry.created.at(-1)?.businessDate).toBe(date);
    },
  );

  it('00:30, "ontem" é a noite anterior à que está em andamento', async () => {
    const chat = await withHistory();
    chat.now = new Date('2026-12-31T03:30:00Z');
    expect(await chat.say(`${COMPLETE} ontem`)).toContain('Noite: 29/12');
  });

  it('o dia dito depois do menu também vale', async () => {
    const chat = new ChatScene();
    await chat.press('acao:menu:0:0:gasto');
    await chat.say('gelo 20 ontem');
    expect(chat.drafts.rows[0].details).toMatchObject({
      businessDate: '2026-12-29',
      lines: [{ name: 'gelo' }],
    });
  });

  it('corrigir a noite aceita "ontem"', async () => {
    const chat = await withHistory();
    await chat.say(COMPLETE);
    await chat.tap('Corrigir');
    await chat.tap('Noite');
    expect(await chat.say('ontem')).toContain('Noite: 29/12');
  });

  it('passar da meia-noite não muda a noite do resumo', async () => {
    const chat = await withHistory();
    chat.now = new Date('2026-12-31T02:50:00Z');
    await chat.say(COMPLETE);
    chat.waitMinutes(20);
    chat.entry.current = { ...chat.entry.current, businessDate: '2026-12-31' };
    await chat.tap('Confirmar');
    expect(chat.entry.created.at(-1)?.businessDate).toBe(TONIGHT);
  });

  it('00:30 com a noite de ontem aberta: "em andamento"', async () => {
    const chat = await withHistory();
    chat.now = new Date('2026-12-31T03:30:00Z');
    expect(await chat.say(COMPLETE)).toContain('Noite: 30/12 (em andamento)');
  });

  it('noite já fechada: avisa e grava', async () => {
    const chat = await withHistory();
    chat.entry.closedNights.add('2026-12-29');
    expect(await chat.say(`${COMPLETE} dia 29/12`)).toContain(
      'Noite: 29/12, já fechada. O resultado dessa noite vai mudar.',
    );
    expect(await chat.tap('Confirmar')).toContain('gravado');
  });

  it('fechada depois do resumo: pede outra confirmação', async () => {
    const chat = await withHistory();
    await chat.say(COMPLETE);
    chat.entry.current = { ...chat.entry.current, closed: true };
    expect(await chat.tap('Confirmar')).toContain(
      'fechada depois do resumo. Confira de novo:',
    );
    expect(chat.entry.created).toHaveLength(1);
    expect(await chat.tap('Confirmar')).toContain('Gasto #154 gravado');
  });

  it('sem permissão nessa noite: diz qual, e nada é gravado', async () => {
    const chat = await withHistory();
    await chat.say(COMPLETE);
    chat.entry.failure = new ForbiddenException('interno');
    expect(await chat.tap('Confirmar')).toBe(
      'Você não pode lançar na noite de 30/12. Nada foi gravado.',
    );
  });
});

describe('vários lançamentos abertos', () => {
  it('o que ainda estava nas perguntas é descartado; o com resumo fica', async () => {
    const chat = await withHistory();
    await chat.say(COMPLETE);
    await chat.say('gasto gelo 20');
    await chat.say('gasto carvão 30');
    expect(chat.drafts.rows.map(({ status }) => status)).toEqual([
      'OPEN',
      'CANCELED',
      'OPEN',
    ]);
  });

  it.each(['confirmar', 'cancelar', 'tipo 2', 'dia 29/12'])(
    '"%s" com dois abertos, contando a nota, pede o botão',
    async (text) => {
      const chat = await withHistory();
      await chat.say(COMPLETE);
      chat.moment.openInvoices = 1;
      expect(await chat.say(text)).toContain('Toque no botão do resumo certo');
      expect(chat.entry.created).toHaveLength(1);
    },
  );

  it('"cancelar" no meio de uma pergunta vale para ela', async () => {
    const chat = await withHistory();
    await chat.say(COMPLETE);
    await chat.say('gasto gelo 20');
    expect(await chat.say('cancelar')).toContain('cancelei');
    expect(chat.drafts.rows.map(({ status }) => status)).toEqual([
      'OPEN',
      'CANCELED',
    ]);
  });

  it('com um só, confirma escrito; sem nenhum, a mensagem não é daqui', async () => {
    const chat = await withHistory();
    expect(await chat.say('confirmar')).toBe('');
    expect(await chat.say('desconto 2 5,00')).toBe('');
    await chat.say(COMPLETE);
    expect(await chat.say('confirmar')).toContain('Gasto #154 gravado');
  });
});

describe('falhas', () => {
  it('tipo desativado depois do resumo: pede outro', async () => {
    const chat = await withHistory();
    await chat.say(COMPLETE);
    chat.entry.types = chat.entry.types.filter(({ id }) => id !== 2);
    expect(await chat.tap('Confirmar')).toContain('foi desativado');
    expect(await chat.tap('2. Gás')).toContain('Tipo: Gás');
    expect(chat.entry.created).toHaveLength(1);
  });

  it('erro 4xx mostra o motivo; o resto vira texto fixo e só o nome vai ao log', async () => {
    const chat = await withHistory();
    await chat.say(COMPLETE);
    const confirm = chat.option('Confirmar').id;
    chat.entry.failure = new UnprocessableEntityException('Insumo inativo');
    expect(await chat.press(confirm)).toBe('Insumo inativo');
    chat.entry.failure = new TypeError('senha do banco');
    const text = await chat.press(confirm);
    expect(text).toContain('se já tiver gravado, eu aviso');
    expect(text).not.toContain('senha');
    expect(chat.logged.at(-1)).toEqual({
      event: 'bot_action_failed',
      action: 'expense',
      step: 'confirm',
      userId: 1,
      error: 'TypeError',
    });
    chat.entry.failure = null;
    expect(await chat.press(confirm)).toContain('gravado');
  });

  it('o log diz a ação e a etapa, nunca o texto', async () => {
    const chat = new ChatScene();
    await chat.say('gasto gelo 20');
    expect(chat.logged).toEqual([
      {
        event: 'bot_action_answered',
        action: 'expense',
        step: 'text',
        userId: 1,
        ms: 0,
      },
    ]);
  });

  it('id de botão desconhecido não quebra', async () => {
    const chat = new ChatScene();
    expect(await chat.press('acao:outra:1:1')).toContain('venceu');
  });
});
