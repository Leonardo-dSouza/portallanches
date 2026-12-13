import { describe, expect, it } from 'vitest';
import { ApiError } from './api-client';
import type { AssistantStreamEvent } from './assistant-types';
import {
  askAssistant,
  createAssistantApi,
  toAssistantEvent,
} from './assistant-api';
import { FakeApiClient } from '../test-support/fake-api-client';
import { FakeAssistantStream } from '../test-support/fake-assistant-routes';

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
      { id, title: null, lastMessageAt: '2026-12-16T22:00:00.000Z' },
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
      { type: 'done', messageId: 5, sources: [] },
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
