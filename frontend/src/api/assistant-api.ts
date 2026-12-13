import type { ApiClient } from './api-client';
import type {
  AssistantStatus,
  AssistantStreamEvent,
  ConversationDetail,
  ConversationSummary,
} from './assistant-types';
import type { EventStreamOpener, SseEvent } from './event-stream';

/** Rotas do assistente do dono (só admin). A pergunta vai por `askAssistant`, que lê o stream. */
export interface AssistantApi {
  status(): Promise<AssistantStatus>;
  listConversations(): Promise<ConversationSummary[]>;
  createConversation(): Promise<{ id: number }>;
  readConversation(id: number): Promise<ConversationDetail>;
  deleteConversation(id: number): Promise<void>;
}

/**
 * Cria o cliente do assistente sobre a instância de `ApiClient`.
 *
 * @example const assistant = createAssistantApi(api); const { enabled } = await assistant.status();
 */
export function createAssistantApi(api: ApiClient): AssistantApi {
  const conversation = (id: number) => `/assistant/conversations/${id}`;
  return {
    status: () => api.request<AssistantStatus>('GET', '/assistant/status'),
    listConversations: () =>
      api.request<ConversationSummary[]>('GET', '/assistant/conversations'),
    createConversation: () =>
      api.request<{ id: number }>('POST', '/assistant/conversations'),
    readConversation: (id) =>
      api.request<ConversationDetail>('GET', conversation(id)),
    deleteConversation: (id) => api.request<void>('DELETE', conversation(id)),
  };
}

const STREAM_TYPES = new Set<string>([
  'step',
  'delta',
  'card',
  'replace',
  'done',
  'error',
]);

/**
 * Evento SSE → evento do assistente; tipo desconhecido (ou ping) é ignorado.
 *
 * @example toAssistantEvent({ type: 'delta', data: '{"text":"Oi"}' }) // { type: 'delta', text: 'Oi' }
 */
export function toAssistantEvent(event: SseEvent): AssistantStreamEvent | null {
  if (!STREAM_TYPES.has(event.type)) return null;
  const data = JSON.parse(event.data) as Record<string, unknown>;
  return { ...data, type: event.type } as AssistantStreamEvent;
}

/**
 * Manda a pergunta e entrega cada evento. Recusa antes do stream (400/404/429/503) rejeita com `ApiError`,
 * com o código e a mensagem do backend.
 *
 * @example await askAssistant(open, 3, 'quanto pão pedir?', (event) => dispatch({ type: 'event', event }), signal);
 */
export function askAssistant(
  open: EventStreamOpener,
  conversationId: number,
  text: string,
  onEvent: (event: AssistantStreamEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const path = `/assistant/conversations/${conversationId}/messages`;
  const deliver = (sse: SseEvent) => {
    const event = toAssistantEvent(sse);
    if (event) onEvent(event);
  };
  return open(path, deliver, signal, { text });
}
