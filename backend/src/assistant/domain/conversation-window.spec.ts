import type {
  ConversationMessage,
  MessageRole,
} from '../contracts/conversation.js';
import {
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

describe('conversationWindow', () => {
  it('manda as últimas 10 mensagens, só papel e texto', () => {
    const window = conversationWindow(alternating(14));

    expect(CONVERSATION_WINDOW).toBe(10);
    expect(window).toHaveLength(10);
    expect(window[0]).toEqual({ role: 'USER', content: 'm5' });
    expect(window.at(-1)).toEqual({ role: 'ASSISTANT', content: 'm14' });
  });

  it('começa sempre por pergunta: corta a resposta solta do começo', () => {
    const window = conversationWindow(alternating(11));

    expect(window).toHaveLength(9);
    expect(window[0]).toEqual({ role: 'USER', content: 'm3' });
  });

  it('conversa curta vai inteira; sem pergunta vai vazia', () => {
    expect(conversationWindow(alternating(3))).toHaveLength(3);
    expect(conversationWindow([message(1, 'ASSISTANT')])).toEqual([]);
  });
});
