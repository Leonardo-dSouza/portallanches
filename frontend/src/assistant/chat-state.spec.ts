import { describe, expect, it } from 'vitest';
import type {
  AssistantStreamEvent,
  ConversationDetail,
} from '../api/assistant-types';
import {
  PAO_FORECAST_CARD,
  SALES_CARD,
  savedMessage,
} from '../test-support/fake-assistant-cards';
import {
  chatReducer,
  EMPTY_CHAT,
  INTERRUPTED_MESSAGE,
  type ChatAction,
  type ChatState,
} from './chat-state';

const CONVERSATION: ConversationDetail = {
  id: 3,
  title: 'oi',
  channel: 'TAB',
  lastMessageAt: '2026-12-16T22:00:00.000Z',
  messages: [
    savedMessage({ id: 1, role: 'USER', content: 'oi' }),
    savedMessage({
      id: 2,
      role: 'ASSISTANT',
      content: 'Olá!',
      sources: [{ tool: 'get_product_sales', label: 'Vendas por produto' }],
      cards: [SALES_CARD],
      unverified: ['R$ 7.183,50'],
      runId: 5,
    }),
  ],
};

const run = (state: ChatState, ...actions: ChatAction[]): ChatState =>
  actions.reduce(chatReducer, state);

const event = (streamed: AssistantStreamEvent): ChatAction => ({
  type: 'event',
  event: streamed,
});

const loaded: ChatAction = { type: 'loaded', conversation: CONVERSATION };
const asked: ChatAction = { type: 'asked', text: 'quanto pão pedir?' };

describe('chatReducer', () => {
  it('carregar põe as mensagens gravadas com os cartões (reabrir não perde a tabela)', () => {
    const dirty: ChatState = { ...EMPTY_CHAT, error: 'antigo' };

    const state = run(dirty, loaded);

    expect(state.conversationId).toBe(3);
    expect(state.error).toBeNull();
    expect(state.entries.map((entry) => entry.content)).toEqual(['oi', 'Olá!']);
    expect(state.entries[1]).toMatchObject({
      id: 2,
      cards: [SALES_CARD],
      unverified: ['R$ 7.183,50'],
      sources: [{ tool: 'get_product_sales', label: 'Vendas por produto' }],
    });
  });

  it('clique num cartão abre uma resposta chegando, sem pergunta nova', () => {
    const state = run(EMPTY_CHAT, loaded, { type: 'clicked' });

    expect(state.entries.map((entry) => entry.id)).toEqual([1, 2]);
    expect(state.pending).toEqual({
      steps: [],
      text: '',
      cards: [],
      replaced: false,
    });
    expect(state.error).toBeNull();
  });

  it('pergunta salva mostra o rótulo como pergunta (sem id) enquanto roda; recusa tira', () => {
    const clicked: ChatAction = {
      type: 'clicked',
      question: 'Cocas da semana',
    };

    const running = run(EMPTY_CHAT, loaded, clicked);
    const refused = run(running, {
      type: 'rejected',
      message: 'Pergunta salva 9 não encontrada',
    });

    expect(running.entries.at(-1)).toMatchObject({
      id: null,
      role: 'USER',
      content: 'Cocas da semana',
    });
    expect(running.pending).not.toBeNull();
    expect(refused.entries.map((entry) => entry.id)).toEqual([1, 2]);
  });

  it('mensagem de refino ou de pergunta salva vai para o fim, já gravada', () => {
    const refined = {
      ...CONVERSATION.messages[1],
      id: 7,
      content: 'Vendas de cocas · novembro',
      refineOf: 2,
    };

    const state = run(
      EMPTY_CHAT,
      loaded,
      { type: 'clicked' },
      { type: 'appended', message: refined },
    );

    expect(state.pending).toBeNull();
    expect(state.entries.map((entry) => entry.id)).toEqual([1, 2, 7]);
    expect(state.entries.at(-1)).toMatchObject({
      role: 'ASSISTANT',
      cards: [SALES_CARD],
      replaced: false,
    });
  });

  it('clique repetido que devolve a mesma mensagem não a mostra duas vezes', () => {
    // O backend devolve a mesma mensagem para o mesmo clique em 10 s (duplo clique depois da resposta pronta).
    const refined = { ...CONVERSATION.messages[1], id: 7, refineOf: 2 };
    const appended = { type: 'appended', message: refined } as const;

    const state = run(
      EMPTY_CHAT,
      loaded,
      { type: 'clicked' },
      appended,
      { type: 'clicked' },
      appended,
    );

    expect(state.pending).toBeNull();
    expect(state.entries.map((entry) => entry.id)).toEqual([1, 2, 7]);
  });

  it('pergunta salva repetida em 10 s não deixa a pergunta duas vezes na tela', () => {
    const answer = { ...CONVERSATION.messages[1], id: 9 };
    const clicked = { type: 'clicked', question: 'Estoque de pão' } as const;
    const appended = { type: 'appended', message: answer } as const;

    const state = run(EMPTY_CHAT, loaded, clicked, appended, clicked, appended);

    expect(state.entries.map((entry) => [entry.role, entry.id])).toEqual([
      ['USER', 1],
      ['ASSISTANT', 2],
      ['USER', null],
      ['ASSISTANT', 9],
    ]);
  });

  it('nova conversa limpa tudo', () => {
    const state = run(EMPTY_CHAT, loaded, asked, { type: 'cleared' });

    expect(state).toEqual(EMPTY_CHAT);
  });

  it('perguntar mostra a pergunta sem id e abre uma resposta vazia', () => {
    const state = run(EMPTY_CHAT, loaded, asked);

    expect(state.entries.at(-1)).toMatchObject({
      id: null,
      role: 'USER',
      content: 'quanto pão pedir?',
    });
    expect(state.pending).toEqual({
      steps: [],
      text: '',
      cards: [],
      replaced: false,
    });
  });

  it('etapa, texto e cartão vão para a resposta em andamento; done grava', () => {
    const state = run(
      EMPTY_CHAT,
      loaded,
      asked,
      event({ type: 'step', tool: 'forecast_supply_order', label: 'Previsão' }),
      event({ type: 'card', card: PAO_FORECAST_CARD }),
      event({ type: 'delta', text: 'Peça ' }),
      event({ type: 'delta', text: '40 pães.' }),
    );

    expect(state.pending).toEqual({
      steps: [{ tool: 'forecast_supply_order', label: 'Previsão' }],
      text: 'Peça 40 pães.',
      cards: [PAO_FORECAST_CARD],
      replaced: false,
    });

    const sources = [{ tool: 'forecast_supply_order', label: 'Previsão' }];
    const done = run(
      state,
      event({ type: 'done', messageId: 9, sources, unverified: ['40'] }),
    );

    expect(done.pending).toBeNull();
    expect(done.entries.at(-1)).toEqual({
      id: 9,
      role: 'ASSISTANT',
      content: 'Peça 40 pães.',
      sources,
      cards: [PAO_FORECAST_CARD],
      unverified: ['40'],
      replaced: false,
    });
  });

  it('evento card antigo (kind forecast com data, sem card) é ignorado sem quebrar', () => {
    const old = {
      type: 'card',
      kind: 'forecast',
      data: {},
    } as unknown as AssistantStreamEvent;

    const state = run(EMPTY_CHAT, asked, event(old));

    expect(state.pending?.cards).toEqual([]);
  });

  it('replace troca o texto pelo aviso e marca a resposta', () => {
    const state = run(
      EMPTY_CHAT,
      asked,
      event({ type: 'delta', text: 'R$ 999,00' }),
      event({ type: 'replace', text: 'Não consegui conferir os valores.' }),
      event({ type: 'done', messageId: 4, sources: [], unverified: [] }),
    );

    expect(state.entries.at(-1)).toMatchObject({
      content: 'Não consegui conferir os valores.',
      replaced: true,
    });
  });

  it('erro no stream fecha a resposta com a mensagem e mantém a pergunta (já gravada)', () => {
    const state = run(
      EMPTY_CHAT,
      asked,
      event({ type: 'delta', text: 'Vou ver' }),
      event({
        type: 'error',
        code: 'ASSISTANT_TIMEOUT',
        message: 'A resposta demorou demais.',
      }),
    );

    expect(state.pending).toBeNull();
    expect(state.error).toBe('A resposta demorou demais.');
    expect(state.entries.map((entry) => entry.role)).toEqual(['USER']);
  });

  it('recusa antes do stream tira a pergunta não gravada', () => {
    const state = run(EMPTY_CHAT, loaded, asked, {
      type: 'rejected',
      message: 'Chegamos ao limite de perguntas de hoje.',
    });

    expect(state.entries.map((entry) => entry.id)).toEqual([1, 2]);
    expect(state.pending).toBeNull();
    expect(state.error).toBe('Chegamos ao limite de perguntas de hoje.');
  });

  it('stream que fecha sem done nem error vira resposta interrompida', () => {
    const state = run(EMPTY_CHAT, asked, { type: 'ended' });

    expect(state.pending).toBeNull();
    expect(state.error).toBe(INTERRUPTED_MESSAGE);
  });

  it('fim do stream depois do done não muda nada', () => {
    const answered = run(
      EMPTY_CHAT,
      asked,
      event({ type: 'done', messageId: 4, sources: [], unverified: [] }),
    );

    expect(run(answered, { type: 'ended' })).toBe(answered);
  });

  it('evento sem resposta em andamento é ignorado', () => {
    const state = run(EMPTY_CHAT, loaded);

    expect(run(state, event({ type: 'delta', text: 'solto' }))).toBe(state);
  });
});
