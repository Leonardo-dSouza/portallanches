import { PASTED_RECEIPT } from '../invoice-chat/domain/chat-replies.js';
import { ChatScene, USER } from './expense-chat-fakes.fixture.js';

describe('menu', () => {
  it.each(['menu', 'Oi', 'olá!', 'Bom dia', 'oi, boa noite'])(
    '"%s" abre o menu',
    async (text) => {
      const chat = new ChatScene();
      expect(await chat.say(text)).toBe('Oi, Ana! O que você quer fazer?');
      expect(chat.titles()).toEqual([
        'Gasto ou compra',
        'Nota fiscal',
        'Vendas de hoje',
        'Gastos de hoje',
        'Estoque baixo',
        'Ajuda',
      ]);
      expect(chat.logged.at(-1)).toMatchObject({ action: 'menu' });
    },
  );

  it.each([
    ['joão pedro', 'Oi, João! O que você quer fazer?'],
    ['  érica  ', 'Oi, Érica! O que você quer fazer?'],
    ['', 'Oi! O que você quer fazer?'],
    ['   ', 'Oi! O que você quer fazer?'],
  ])('login "%s" recebe "%s"', async (name, greeting) => {
    const chat = new ChatScene();
    expect(await chat.say('oi', { ...USER, name })).toBe(greeting);
  });

  it('saudação com pergunta vai ao assistente', async () => {
    const chat = new ChatScene();
    expect(await chat.say('oi, quanto vendi hoje?')).toBe('');
  });

  it('depois de "Gasto ou compra", vale sem a palavra gasto', async () => {
    const chat = new ChatScene();
    await chat.say('oi');
    expect(await chat.tap('Gasto ou compra')).toBe(
      'O que foi, quanto e de onde? Exemplo: gelo 20 no Mercado Exemplo',
    );
    expect(await chat.say('20')).toBe('O que foi e em qual lugar?');
    await chat.say('gelo no Mercado Exemplo');
    expect(await chat.tap('1.')).toContain(
      'Gelo · Mercado Exemplo\nPago: R$ 20,00',
    );
  });

  it.each([
    ['Vendas de hoje', 'pergunta: Quanto vendi hoje?'],
    ['Gastos de hoje', 'pergunta: Quais foram os gastos de hoje?'],
    ['Estoque baixo', 'pergunta: O que está com estoque baixo?'],
    ['Nota fiscal', 'Mande a foto do QR Code do cupom.'],
  ])('%s', async (title, reply) => {
    const chat = new ChatScene();
    await chat.say('menu');
    expect(await chat.tap(title)).toBe(reply);
  });

  it('linha de um menu que não existe mais abre o atual', async () => {
    const chat = new ChatScene();
    expect(await chat.press('acao:menu:0:0:antiga')).toBe(
      'Oi, Ana! O que você quer fazer?',
    );
  });
});

describe('"quero lançar" (uso real de 2026-12-30)', () => {
  it.each(['Quero lançar', 'lancar', 'adicionar', 'quero lançar um gasto'])(
    '"%s" abre um gasto',
    async (text) => {
      const chat = new ChatScene();
      expect(await chat.say(text)).toBe(
        'O que foi, quanto e de onde? Exemplo: gelo 20 no Mercado Exemplo',
      );
    },
  );

  it('com um gasto em pergunta, repete a pergunta e guarda o valor', async () => {
    const chat = new ChatScene();
    const asked = await chat.say('gastei 35,90 no Mercado Exemplo');
    expect(await chat.say('Quero lançar')).toBe(asked);
    await chat.say('queijo');
    const summary = await chat.tap('1.');
    expect(summary).toContain('Queijo · Mercado Exemplo');
    expect(summary).toContain('35,90');
  });

  it('com o resumo na tela, mostra o resumo e não grava', async () => {
    const chat = new ChatScene();
    await chat.say('gasto gelo 20 no Mercado Exemplo');
    const summary = await chat.tap('1.');
    expect(await chat.say('adicionar')).toBe(summary);
    expect(chat.entry.created).toEqual([]);
    expect(await chat.say('sim')).toContain('gravado');
  });

  it('nota não vira item: pede a foto', async () => {
    const chat = new ChatScene();
    expect(await chat.say('quero lançar uma nota')).toBe(
      'Mande a foto do QR Code do cupom.',
    );
  });
});

describe('cupom colado', () => {
  it('o exemplo da resposta ao cupom colado abre um gasto', async () => {
    const chat = new ChatScene();
    const example = PASTED_RECEIPT.split('\n').at(-1) ?? '';
    expect(example).toMatch(/^gastei /);
    expect(await chat.say(example)).toBe('O que foi?');
    await chat.say('queijo');
    const summary = await chat.tap('1.');
    expect(summary).toContain('Mercado Exemplo');
    expect(summary).toContain('35,90');
  });
});
