import type {
  ConversationMessage,
  MessageRole,
} from '../contracts/conversation.js';
import type { AnswerCard } from '../contracts/answer-parts.js';
import { PRODUCT_SALES_CARD } from './answer-cards.fixture.js';
import { cardText } from './card-text.js';
import {
  CARD_ON_SCREEN,
  withoutCardMark,
  CONVERSATION_WINDOW,
  conversationWindow,
} from './conversation-window.js';

const message = (id: number, role: MessageRole): ConversationMessage => ({
  id,
  role,
  content: `m${id}`,
  sources: [{ tool: 'GetSalesSummaryTool', label: 'Vendas' }],
  cards: [],
  unverified: [],
  runId: null,
  refineOf: null,
  createdAt: new Date('2026-12-11T22:00:00.000Z'),
});

/** m1 pergunta, m2 resposta, m3 pergunta... */
const alternating = (count: number): ConversationMessage[] =>
  Array.from({ length: count }, (_, index) =>
    message(index + 1, index % 2 === 0 ? 'USER' : 'ASSISTANT'),
  );

const CARD: AnswerCard = {
  ...PRODUCT_SALES_CARD,
  v: 1,
  options: [],
  source: null,
};

describe('conversationWindow', () => {
  it('manda as últimas 10 mensagens, só papel e texto', () => {
    const window = conversationWindow(alternating(14)).messages;

    expect(CONVERSATION_WINDOW).toBe(10);
    expect(window).toHaveLength(10);
    expect(window[0]).toEqual({ role: 'USER', content: 'm5' });
    expect(window.at(-1)).toEqual({ role: 'ASSISTANT', content: 'm14' });
  });

  it('começa sempre por pergunta: corta a resposta solta do começo', () => {
    const window = conversationWindow(alternating(11)).messages;

    expect(window).toHaveLength(9);
    expect(window[0]).toEqual({ role: 'USER', content: 'm3' });
  });

  it('conversa curta vai inteira; sem pergunta vai vazia', () => {
    expect(conversationWindow(alternating(3)).messages).toHaveLength(3);
    expect(conversationWindow([message(1, 'ASSISTANT')])).toEqual({
      messages: [],
      questions: [],
      cardTexts: [],
    });
  });

  it('resposta com cartão leva o texto do cartão junto (o modelo entende "e a 2L?")', () => {
    const answer = { ...message(2, 'ASSISTANT'), cards: [CARD] };
    const window = conversationWindow([message(1, 'USER'), answer]);

    expect(window.messages[1].content).toBe(
      `m2\n\n${CARD_ON_SCREEN}\n${cardText(CARD)}`,
    );
    expect(window.cardTexts).toEqual([cardText(CARD)]);
  });

  it('perguntas da evidência: só as do dono, nunca respostas do modelo', () => {
    const window = conversationWindow(alternating(4));

    expect(window.questions).toEqual(['m1', 'm3']);
  });

  it('resposta nascida de clique (só cartão) não repete o texto', () => {
    const text = cardText(CARD);
    const refined = {
      ...message(2, 'ASSISTANT'),
      content: text,
      cards: [CARD],
    };
    const window = conversationWindow([message(1, 'USER'), refined]);

    expect(window.messages[1].content).toBe(`${CARD_ON_SCREEN}\n${text}`);
  });

  // Regressão 2026-12-21 (Playwright da Tarefa 23): sem a marca, o modelo via a tabela como texto dele nas
  // respostas anteriores e passou a copiá-la no fim da resposta nova.
  it('marca o texto do cartão como mostrado pelo sistema, nunca como fala do modelo', () => {
    const answer = { ...message(2, 'ASSISTANT'), cards: [CARD, CARD] };
    const window = conversationWindow([message(1, 'USER'), answer]);

    const content = window.messages[1].content;
    expect(content.split(CARD_ON_SCREEN)).toHaveLength(3);
    expect(content.startsWith('m2\n\n')).toBe(true);
  });

  it('marca que o modelo escreveu numa resposta antiga não volta para ele', () => {
    const copied = {
      ...message(2, 'ASSISTANT'),
      content: `Vendeu bem.\n\n${CARD_ON_SCREEN}\nResumo das vendas`,
    };
    const window = conversationWindow([message(1, 'USER'), copied]);

    expect(window.messages[1].content).toBe('Vendeu bem.');
  });
});

// Regressão 2026-12-22 (primeiro uso no WhatsApp): o modelo copiou a marca e o dono viu "[Cartão na tela]".
describe('withoutCardMark', () => {
  it('corta a marca e o que o modelo copiou depois dela', () => {
    const text = `Hoje: R$ 0,00.\n\n${CARD_ON_SCREEN}\nResumo das vendas · hoje`;

    expect(withoutCardMark(text)).toBe('Hoje: R$ 0,00.');
  });

  it('marca no começo: tira só a marca, a resposta fica', () => {
    expect(withoutCardMark(`${CARD_ON_SCREEN}\nHoje: R$ 0,00.`)).toBe(
      'Hoje: R$ 0,00.',
    );
  });

  it('texto sem marca fica igual', () => {
    expect(withoutCardMark('Hoje: R$ 0,00.')).toBe('Hoje: R$ 0,00.');
  });
});
