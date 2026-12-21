// Estado da conversa na aba Assistente: as mensagens gravadas e a resposta que está chegando pelo stream.
// Redutor puro: o hook (`use-assistant-chat.ts`) só traduz o stream e as falhas em ações.
import type { AnswerCard } from '../api/assistant-card-types';
import type {
  AssistantMessage,
  AssistantRole,
  AssistantStreamEvent,
  ConversationDetail,
  MessageSource,
} from '../api/assistant-types';

/** Uma consulta feita enquanto o assistente responde ("Fiado em aberto"). */
export interface ChatStep {
  tool: string;
  label: string;
}

/** Mensagem na tela, com os cartões gravados (reabrir a conversa traz a mesma tabela). */
export interface ChatEntry {
  /** Id gravado; nulo para a pergunta recém-enviada (o backend não devolve o id dela). */
  id: number | null;
  role: AssistantRole;
  content: string;
  sources: MessageSource[];
  cards: AnswerCard[];
  /** Valores marcados "⚠ não conferido" no texto. */
  unverified: string[];
  /** A conferência trocou o texto do modelo por um aviso fixo. */
  replaced: boolean;
}

/** A resposta que está chegando. */
export interface PendingAnswer {
  steps: ChatStep[];
  text: string;
  cards: AnswerCard[];
  replaced: boolean;
}

export interface ChatState {
  conversationId: number | null;
  entries: ChatEntry[];
  pending: PendingAnswer | null;
  error: string | null;
}

export type ChatAction =
  | { type: 'loaded'; conversation: ConversationDetail }
  /** Nova conversa: tela limpa; a conversa só é criada no backend na primeira pergunta. */
  | { type: 'cleared' }
  | { type: 'asked'; text: string }
  /**
   * Clique sem modelo: refino (a resposta chega sem pergunta nova) ou pergunta salva (o rótulo aparece como
   * pergunta, como o backend grava).
   */
  | { type: 'clicked'; question?: string }
  /** Resposta que nasceu de um clique (refino, pergunta salva): já gravada, vai para o fim. */
  | { type: 'appended'; message: AssistantMessage }
  | { type: 'event'; event: AssistantStreamEvent }
  /** Recusa antes do stream (cota, desligado, rede): a pergunta não foi gravada e sai da tela. */
  | { type: 'rejected'; message: string }
  /** O stream fechou; sem `done` nem `error` antes, a resposta foi cortada. */
  | { type: 'ended' };

export const INTERRUPTED_MESSAGE =
  'A resposta foi interrompida no meio. Tente de novo.';

export const EMPTY_CHAT: ChatState = {
  conversationId: null,
  entries: [],
  pending: null,
  error: null,
};

const EMPTY_ANSWER: PendingAnswer = {
  steps: [],
  text: '',
  cards: [],
  replaced: false,
};

function savedEntry(message: AssistantMessage): ChatEntry {
  const { id, role, content, sources, cards, unverified } = message;
  return { id, role, content, sources, cards, unverified, replaced: false };
}

/** Pergunta que o backend não gravou (recusa, ou pergunta salva repetida) sai da tela. */
function withoutUnsavedQuestion(entries: ChatEntry[]): ChatEntry[] {
  const last = entries.at(-1);
  const unsaved = last?.role === 'USER' && last.id === null;
  return unsaved ? entries.slice(0, -1) : entries;
}

function appendedState(state: ChatState, message: AssistantMessage): ChatState {
  // Clique repetido em 10 s recebe do backend a mesma mensagem: ela já está na tela, e a pergunta de novo não.
  const shown = state.entries.some((entry) => entry.id === message.id);
  const entries = shown
    ? withoutUnsavedQuestion(state.entries)
    : [...state.entries, savedEntry(message)];
  return { ...state, entries, pending: null, error: null };
}

function loadedState(conversation: ConversationDetail): ChatState {
  const entries = conversation.messages.map(savedEntry);
  return { ...EMPTY_CHAT, conversationId: conversation.id, entries };
}

function clickedState(state: ChatState, question?: string): ChatState {
  if (question !== undefined) return askedState(state, question);
  return { ...state, pending: EMPTY_ANSWER, error: null };
}

function askedState(state: ChatState, text: string): ChatState {
  const question: ChatEntry = {
    id: null,
    role: 'USER',
    content: text,
    sources: [],
    cards: [],
    unverified: [],
    replaced: false,
  };
  const entries = [...state.entries, question];
  return { ...state, entries, pending: EMPTY_ANSWER, error: null };
}

function rejectedState(state: ChatState, message: string): ChatState {
  const entries = withoutUnsavedQuestion(state.entries);
  return { ...state, entries, pending: null, error: message };
}

function endedState(state: ChatState): ChatState {
  if (!state.pending) return state;
  return { ...state, pending: null, error: INTERRUPTED_MESSAGE };
}

type DoneEvent = Extract<AssistantStreamEvent, { type: 'done' }>;

function answerEntry(pending: PendingAnswer, done: DoneEvent): ChatEntry {
  const { text, cards, replaced } = pending;
  return {
    id: done.messageId,
    role: 'ASSISTANT',
    content: text,
    sources: done.sources,
    cards,
    unverified: done.unverified,
    replaced,
  };
}

/** Evento `card` do formato antigo (`kind` + `data`, antes da Etapa 1.5) não tem `card`: fica de fora. */
function withCard(
  pending: PendingAnswer,
  card: AnswerCard | undefined,
): PendingAnswer {
  if (!card) return pending;
  return { ...pending, cards: [...pending.cards, card] };
}

type StreamType = AssistantStreamEvent['type'];

type StreamHandler<K extends StreamType> = (
  state: ChatState,
  pending: PendingAnswer,
  event: Extract<AssistantStreamEvent, { type: K }>,
) => ChatState;

const withPending = (state: ChatState, pending: PendingAnswer): ChatState => ({
  ...state,
  pending,
});

const STREAM_HANDLERS: { [K in StreamType]: StreamHandler<K> } = {
  step: (state, pending, { tool, label }) =>
    withPending(state, {
      ...pending,
      steps: [...pending.steps, { tool, label }],
    }),
  delta: (state, pending, event) =>
    withPending(state, { ...pending, text: pending.text + event.text }),
  card: (state, pending, event) =>
    withPending(state, withCard(pending, event.card)),
  replace: (state, pending, event) =>
    withPending(state, { ...pending, text: event.text, replaced: true }),
  done: (state, pending, event) => ({
    ...state,
    pending: null,
    entries: [...state.entries, answerEntry(pending, event)],
  }),
  error: (state, _pending, event) => ({
    ...state,
    pending: null,
    error: event.message,
  }),
};

/** Evento fora de uma resposta em andamento (chegou depois do fim) é ignorado. */
function streamedState(
  state: ChatState,
  event: AssistantStreamEvent,
): ChatState {
  if (!state.pending) return state;
  const handle = STREAM_HANDLERS[event.type] as StreamHandler<StreamType>;
  return handle(state, state.pending, event);
}

/**
 * Redutor da conversa: carregar, perguntar, cada evento do stream, recusa e fim do stream.
 *
 * @example const [chat, dispatch] = useReducer(chatReducer, EMPTY_CHAT); dispatch({ type: 'asked', text: 'oi' });
 */
export function chatReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case 'loaded':
      return loadedState(action.conversation);
    case 'cleared':
      return EMPTY_CHAT;
    case 'asked':
      return askedState(state, action.text);
    case 'clicked':
      return clickedState(state, action.question);
    case 'appended':
      return appendedState(state, action.message);
    case 'event':
      return streamedState(state, action.event);
    case 'rejected':
      return rejectedState(state, action.message);
    case 'ended':
      return endedState(state);
  }
}
