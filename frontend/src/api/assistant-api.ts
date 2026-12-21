import type { ApiClient } from './api-client';
import type {
  AliasView,
  AssistantMessage,
  AssistantStatus,
  AssistantStreamEvent,
  ConversationDetail,
  ConversationSummary,
  CreateShortcutBody,
  RefineBody,
  RememberAliasBody,
  ShortcutView,
  TraceView,
} from './assistant-types';
import type { EventStreamOpener, SseEvent } from './event-stream';

/** Conversas: listar, abrir, criar e apagar. */
interface ConversationRoutes {
  status(): Promise<AssistantStatus>;
  listConversations(): Promise<ConversationSummary[]>;
  createConversation(): Promise<{ id: number }>;
  readConversation(id: number): Promise<ConversationDetail>;
  deleteConversation(id: number): Promise<void>;
}

/** Cliques nos cartões, sem modelo: refino, rastro, apelidos e perguntas salvas. */
interface ClickRoutes {
  /** Refaz a consulta do cartão com o botão clicado; devolve a resposta nova (já gravada). */
  refine(messageId: number, body: RefineBody): Promise<AssistantMessage>;
  trace(messageId: number): Promise<TraceView>;
  listAliases(): Promise<AliasView[]>;
  rememberAlias(body: RememberAliasBody): Promise<AliasView>;
  deleteAlias(id: number): Promise<void>;
  listShortcuts(): Promise<ShortcutView[]>;
  createShortcut(body: CreateShortcutBody): Promise<ShortcutView>;
  renameShortcut(id: number, label: string): Promise<ShortcutView>;
  deleteShortcut(id: number): Promise<void>;
  /** Roda a pergunta salva na conversa; o backend grava o rótulo como pergunta e devolve a resposta. */
  runShortcut(id: number, conversationId: number): Promise<AssistantMessage>;
}

/** Rotas do assistente do dono (só admin). A pergunta vai por `askAssistant`, que lê o stream. */
export type AssistantApi = ConversationRoutes & ClickRoutes;

function conversationRoutes(api: ApiClient): ConversationRoutes {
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

const message = (id: number) => `/assistant/messages/${id}`;
const alias = (id: number) => `/assistant/aliases/${id}`;
const shortcut = (id: number) => `/assistant/shortcuts/${id}`;

function aliasRoutes(api: ApiClient) {
  return {
    listAliases: () => api.request<AliasView[]>('GET', '/assistant/aliases'),
    rememberAlias: (body: RememberAliasBody) =>
      api.request<AliasView>('POST', '/assistant/aliases', body),
    deleteAlias: (id: number) => api.request<void>('DELETE', alias(id)),
  };
}

function shortcutRoutes(api: ApiClient) {
  return {
    listShortcuts: () =>
      api.request<ShortcutView[]>('GET', '/assistant/shortcuts'),
    createShortcut: (body: CreateShortcutBody) =>
      api.request<ShortcutView>('POST', '/assistant/shortcuts', body),
    renameShortcut: (id: number, label: string) =>
      api.request<ShortcutView>('PATCH', shortcut(id), { label }),
    deleteShortcut: (id: number) => api.request<void>('DELETE', shortcut(id)),
    runShortcut: (id: number, conversationId: number) =>
      api.request<AssistantMessage>('POST', `${shortcut(id)}/run`, {
        conversationId,
      }),
  };
}

function clickRoutes(api: ApiClient): ClickRoutes {
  return {
    refine: (id, body) =>
      api.request<AssistantMessage>('POST', `${message(id)}/refine`, body),
    trace: (id) => api.request<TraceView>('GET', `${message(id)}/trace`),
    ...aliasRoutes(api),
    ...shortcutRoutes(api),
  };
}

/**
 * Cria o cliente do assistente sobre a instância de `ApiClient`.
 *
 * @example const assistant = createAssistantApi(api); const { enabled } = await assistant.status();
 */
export function createAssistantApi(api: ApiClient): AssistantApi {
  return { ...conversationRoutes(api), ...clickRoutes(api) };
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
