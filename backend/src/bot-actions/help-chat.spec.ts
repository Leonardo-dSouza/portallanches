import {
  COMMANDS,
  GLOSSARY_TEXT,
} from '../invoice-chat/domain/command-glossary.js';
import { HELP_PAGES } from './domain/help.js';
import { EDITS, parseEdit } from './domain/typed-answer.js';
import { ChatScene, USER } from './expense-chat-fakes.fixture.js';

const START = 'gasto gelo 20 no Mercado Exemplo';

describe('ajuda: só o que serve agora', () => {
  it('nada aberto: visão geral em até 8 linhas, com a lista de assuntos', async () => {
    const chat = new ChatScene();
    expect(await chat.say('ajuda')).toBe(`*Gasto ou compra*
Escreva: *gasto gelo 20 no Mercado Exemplo*

*Nota fiscal*
Mande a foto do QR Code do cupom

*Perguntas*
Escreva: *quanto vendi hoje?*`);
    expect(chat.titles()).toEqual([
      'Lançar gasto',
      'Corrigir o gasto',
      'Lançar nota',
      'Corrigir a nota',
      'Perguntas',
    ]);
    expect(chat.logged.at(-1)).toMatchObject({ action: 'help' });
  });

  it.each([
    'Lançar gasto',
    'Corrigir o gasto',
    'Lançar nota',
    'Corrigir a nota',
    'Perguntas',
  ])('a linha "%s" mostra o detalhe', async (title) => {
    const chat = new ChatScene();
    await chat.say('ajuda');
    expect(await chat.tap(title)).toMatch(new RegExp(`^\\*${title}\\*\n`));
  });

  it('nota aberta: só a da nota', async () => {
    const chat = new ChatScene();
    chat.moment.openInvoices = 1;
    expect(await chat.say('ajuda')).toBe(GLOSSARY_TEXT);
  });

  it('gasto aberto: só a do gasto', async () => {
    const chat = new ChatScene();
    await chat.say(START);
    const text = await chat.say('Ajuda!');
    expect(text).toMatch(/^\*Corrigir o gasto\*/);
    expect(text).not.toContain('nota');
  });

  it('a linha Ajuda do menu segue a mesma regra', async () => {
    const chat = new ChatScene();
    await chat.say(START);
    await chat.say('menu');
    expect(await chat.tap('Ajuda')).toMatch(/^\*Corrigir o gasto\*/);
  });
});

describe('ajuda com nota e gasto abertos', () => {
  async function bothOpen(): Promise<ChatScene> {
    const chat = new ChatScene();
    chat.moment.openInvoices = 1;
    await chat.say(START);
    return chat;
  }

  it('vale o último que o bot mostrou, e pedir ajuda não muda isso', async () => {
    const chat = await bothOpen();
    const ofExpense = /^\*Corrigir o gasto\*[^]*\n\nDa nota: \*ajuda nota\*$/;
    expect(await chat.say('ajuda')).toMatch(ofExpense);
    chat.actions.invoiceShown(USER);
    const ofInvoice = `${GLOSSARY_TEXT}\n\nDo gasto: *ajuda gasto*`;
    expect(await chat.say('ajuda')).toBe(ofInvoice);
    expect(await chat.say('ajuda gasto')).toMatch(/^\*Corrigir o gasto\*/);
    expect(await chat.say('ajuda')).toBe(ofInvoice);
  });

  it('gasto aberto pelo menu também conta como o último', async () => {
    const chat = await bothOpen();
    chat.actions.invoiceShown(USER);
    await chat.say('menu');
    await chat.tap('Gasto ou compra');
    expect(await chat.say('ajuda')).toMatch(/^\*Corrigir o gasto\*/);
  });

  it('"ajuda nota" mostra a da nota', async () => {
    expect(await (await bothOpen()).say('ajuda nota')).toBe(GLOSSARY_TEXT);
  });
});

describe('ajuda de um assunto sem nada aberto', () => {
  it.each([
    ['ajuda gasto', '*Lançar gasto*'],
    ['ajuda nota fiscal', '*Lançar nota*'],
    ['ajuda de quem?', ''],
  ])('%s', async (text, title) => {
    const [first] = (await new ChatScene().say(text)).split('\n');
    expect(first).toBe(title);
  });
});

describe('textos da ajuda', () => {
  it('cada um cabe numa olhada, com a linha da outra ajuda', () => {
    for (const { text } of Object.values(HELP_PAGES))
      expect(text.length).toBeLessThanOrEqual(480);
  });

  it('todo comando está documentado em algum lugar', () => {
    const all = Object.values(HELP_PAGES)
      .map(({ text }) => text)
      .join('\n');
    const commands = COMMANDS.filter(({ word }) => word !== 'ajuda');
    for (const { word } of commands) expect(all).toContain(`*${word}`);
    for (const { example } of EDITS) expect(all).toContain(`*${example}*:`);
    for (const { example, field } of EDITS)
      expect(parseEdit(example)).toMatchObject({ field });
  });

  it('a conversa de exemplo acontece como está escrita', async () => {
    const chat = new ChatScene();
    const text = await chat.say('ajuda gasto');
    const [, first] = /Você: (comprei .*)/.exec(text) ?? [];
    const [, asked] = /Eu: (Quanto .*)/.exec(text) ?? [];
    const [, second] = /Você: (60 .*)/.exec(text) ?? [];
    expect(await chat.say(first)).toBe(asked);
    await chat.say(second);
    expect(await chat.tap('1.')).toContain(
      'Posso gravar e adicionar no estoque?',
    );
    expect(await chat.say('sim')).toContain('gravado');
  });
});
