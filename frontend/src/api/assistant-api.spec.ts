import { describe, expect, it } from 'vitest';
import { ApiError } from './api-client';
import type { AssistantStreamEvent } from './assistant-types';
import {
  askAssistant,
  createAssistantApi,
  toAssistantEvent,
} from './assistant-api';
import { FakeApiClient } from '../test-support/fake-api-client';
import { SALES_CARD, savedMessage } from '../test-support/fake-assistant-cards';
import { FakeAssistantStream } from '../test-support/fake-assistant-routes';

/** Cliente com a conversa 3, cuja resposta 42 tem o cartão de vendas de cocas. */
function clientWithAnswer(): FakeApiClient {
  const client = new FakeApiClient();
  client.assistant.conversations = [
    {
      id: 3,
      title: 'quantas cocas vendi?',
      channel: 'TAB',
      lastMessageAt: '2026-12-16T22:00:00.000Z',
      messages: [
        savedMessage({
          id: 42,
          role: 'ASSISTANT',
          content: 'Vendas de cocas',
          cards: [SALES_CARD],
        }),
      ],
    },
  ];
  return client;
}

describe('createAssistantApi', () => {
  it('status, criar, listar, ler e apagar conversas', async () => {
    const client = new FakeApiClient();
    const api = createAssistantApi(client);

    const status = await api.status();
    const { id } = await api.createConversation();
    const list = await api.listConversations();
    const detail = await api.readConversation(id);
    await api.deleteConversation(id);

    expect(status).toEqual({ enabled: true, model: 'claude-haiku-5-5' });
    expect(list).toEqual([
      {
        id,
        title: null,
        channel: 'TAB',
        lastMessageAt: '2026-12-16T22:00:00.000Z',
      },
    ]);
    expect(detail.messages).toEqual([]);
    expect(client.lines).toEqual([
      'GET /assistant/status',
      'POST /assistant/conversations',
      'GET /assistant/conversations',
      `GET /assistant/conversations/${id}`,
      `DELETE /assistant/conversations/${id}`,
    ]);
    await expect(api.readConversation(id)).rejects.toMatchObject({
      status: 404,
    });
  });
});

describe('createAssistantApi: cliques nos cartões', () => {
  it('refino e rastro de uma resposta', async () => {
    const client = clientWithAnswer();
    const api = createAssistantApi(client);
    const body = { cardIndex: 0, optionId: 'mes-2026-11' };

    const refined = await api.refine(42, body);
    const trace = await api.trace(42);

    expect(refined).toMatchObject({
      role: 'ASSISTANT',
      refineOf: 42,
      cards: [SALES_CARD],
    });
    expect(trace).toEqual({ run: null, steps: [] });
    expect(client.calls.slice(-2)).toEqual([
      { method: 'POST', path: '/assistant/messages/42/refine', body },
      { method: 'GET', path: '/assistant/messages/42/trace', body: undefined },
    ]);
  });

  it('apelidos: listar, lembrar e apagar', async () => {
    const client = clientWithAnswer();
    const api = createAssistantApi(client);
    const remember = { messageId: 42, cardIndex: 0, optionId: 'remember' };

    const learned = await api.rememberAlias(remember);
    const listed = await api.listAliases();
    await api.deleteAlias(learned.id);

    expect(listed).toEqual([learned]);
    expect(await api.listAliases()).toEqual([]);
    expect(client.lines.slice(0, 3)).toEqual([
      'POST /assistant/aliases',
      'GET /assistant/aliases',
      `DELETE /assistant/aliases/${learned.id}`,
    ]);
  });

  it('perguntas salvas: fixar, listar, renomear, rodar e apagar', async () => {
    const client = clientWithAnswer();
    const api = createAssistantApi(client);

    const pinned = await api.createShortcut({ messageId: 42, cardIndex: 0 });
    const renamed = await api.renameShortcut(pinned.id, 'Cocas');
    const answer = await api.runShortcut(pinned.id, 3);
    const listed = await api.listShortcuts();
    await api.deleteShortcut(pinned.id);

    expect(renamed.label).toBe('Cocas');
    expect(listed).toEqual([renamed]);
    expect(answer.role).toBe('ASSISTANT');
    expect(
      client.calls.map(({ method, path, body }) => [method, path, body]),
    ).toEqual([
      ['POST', '/assistant/shortcuts', { messageId: 42, cardIndex: 0 }],
      ['PATCH', `/assistant/shortcuts/${pinned.id}`, { label: 'Cocas' }],
      ['POST', `/assistant/shortcuts/${pinned.id}/run`, { conversationId: 3 }],
      ['GET', '/assistant/shortcuts', undefined],
      ['DELETE', `/assistant/shortcuts/${pinned.id}`, undefined],
    ]);
  });
});

describe('toAssistantEvent', () => {
  it('junta o tipo do SSE ao JSON do dado', () => {
    expect(toAssistantEvent({ type: 'delta', data: '{"text":"Oi"}' })).toEqual({
      type: 'delta',
      text: 'Oi',
    });
  });

  it('tipo desconhecido é ignorado', () => {
    expect(toAssistantEvent({ type: 'ping', data: '{}' })).toBeNull();
  });
});

describe('askAssistant', () => {
  it('manda a pergunta como POST da conversa e entrega os eventos', async () => {
    const stream = new FakeAssistantStream();
    stream.script = [
      { type: 'delta', text: 'São 2.' },
      { type: 'done', messageId: 5, sources: [], unverified: [] },
    ];
    const events: AssistantStreamEvent[] = [];

    await askAssistant(
      stream.opener,
      3,
      'quanto de fiado?',
      (event) => events.push(event),
      new AbortController().signal,
    );

    expect(stream.asked).toEqual([
      {
        path: '/assistant/conversations/3/messages',
        body: { text: 'quanto de fiado?' },
      },
    ]);
    expect(events).toEqual(stream.script);
  });

  it('recusa antes do stream rejeita com o ApiError do backend', async () => {
    const stream = new FakeAssistantStream();
    stream.rejection = new ApiError(
      429,
      'Limite de hoje',
      'ASSISTANT_DAILY_LIMIT',
    );

    await expect(
      askAssistant(
        stream.opener,
        3,
        'oi',
        () => {},
        new AbortController().signal,
      ),
    ).rejects.toMatchObject({ status: 429, code: 'ASSISTANT_DAILY_LIMIT' });
  });
});
