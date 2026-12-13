import { describe, expect, it } from 'vitest';
import type {
  AssistantStreamEvent,
  ConversationDetail,
  SupplyForecast,
} from '../api/assistant-types';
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
  lastMessageAt: '2026-12-16T22:00:00.000Z',
  messages: [
    {
      id: 1,
      role: 'USER',
      content: 'oi',
      sources: [],
      createdAt: '2026-12-16T21:59:00.000Z',
    },
    {
      id: 2,
      role: 'ASSISTANT',
      content: 'Olá!',
      sources: [{ tool: 'get_fiado_totals', label: 'Fiado em aberto' }],
      createdAt: '2026-12-16T22:00:00.000Z',
    },
  ],
};

const FORECAST: SupplyForecast = {
  supplyId: 10,
  supplyName: 'Pão de hambúrguer',
  countUnit: 'un',
  days: [
    {
      businessDate: '2026-12-18',
      weekday: 'sexta',
      samples: [{ businessDate: '2026-12-11', quantity: 40 }],
      average: 40,
    },
  ],
  expected: 40,
  marginPercent: 10,
  withMargin: 44,
  balance: 4,
  balanceKnown: true,
  toOrder: 40,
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
  it('carregar põe as mensagens gravadas, sem cartões, e limpa o resto', () => {
    const dirty: ChatState = { ...EMPTY_CHAT, error: 'antigo' };

    const state = run(dirty, loaded);

    expect(state.conversationId).toBe(3);
    expect(state.error).toBeNull();
    expect(state.entries.map((entry) => entry.content)).toEqual(['oi', 'Olá!']);
    expect(state.entries[1]).toMatchObject({
      id: 2,
      cards: [],
      sources: [{ tool: 'get_fiado_totals', label: 'Fiado em aberto' }],
    });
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
      event({ type: 'card', kind: 'forecast', data: FORECAST }),
      event({ type: 'delta', text: 'Peça ' }),
      event({ type: 'delta', text: '40 pães.' }),
    );

    expect(state.pending).toEqual({
      steps: [{ tool: 'forecast_supply_order', label: 'Previsão' }],
      text: 'Peça 40 pães.',
      cards: [FORECAST],
      replaced: false,
    });

    const sources = [{ tool: 'forecast_supply_order', label: 'Previsão' }];
    const done = run(state, event({ type: 'done', messageId: 9, sources }));

    expect(done.pending).toBeNull();
    expect(done.entries.at(-1)).toEqual({
      id: 9,
      role: 'ASSISTANT',
      content: 'Peça 40 pães.',
      sources,
      cards: [FORECAST],
      replaced: false,
    });
  });

  it('replace troca o texto pelo aviso e marca a resposta', () => {
    const state = run(
      EMPTY_CHAT,
      asked,
      event({ type: 'delta', text: 'R$ 999,00' }),
      event({ type: 'replace', text: 'Não consegui conferir os valores.' }),
      event({ type: 'done', messageId: 4, sources: [] }),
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
      event({ type: 'done', messageId: 4, sources: [] }),
    );

    expect(run(answered, { type: 'ended' })).toBe(answered);
  });

  it('evento sem resposta em andamento é ignorado', () => {
    const state = run(EMPTY_CHAT, loaded);

    expect(run(state, event({ type: 'delta', text: 'solto' }))).toBe(state);
  });
});
