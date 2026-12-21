import {
  useCallback,
  useEffect,
  useReducer,
  useRef,
  type Dispatch,
} from 'react';
import { ApiError } from '../api/api-client';
import { askAssistant, type AssistantApi } from '../api/assistant-api';
import { errorMessage } from '../api/error-message';
import type { EventStreamOpener } from '../api/event-stream';
import {
  chatReducer,
  EMPTY_CHAT,
  type ChatAction,
  type ChatState,
} from './chat-state';
import { useCardClicks, type CardClick } from './use-card-clicks';

export const OFFLINE_MESSAGE =
  'Não consegui falar com o servidor. Confira a conexão e tente de novo.';

export interface AssistantChat {
  chat: ChatState;
  /** Abre uma conversa gravada (a resposta em andamento é cancelada). */
  select(id: number): Promise<void>;
  /** Tela limpa; a conversa nova só é criada na primeira pergunta. */
  clear(): void;
  /** Falso quando a pergunta foi recusada antes do stream: o texto volta para o campo. */
  ask(text: string): Promise<boolean>;
  /** Clique num botão de cartão (refino sem modelo ou "Lembrar que…"). */
  click: CardClick;
}

interface QuestionDeps {
  api: AssistantApi;
  open: EventStreamOpener;
  dispatch: Dispatch<ChatAction>;
}

async function conversationFor(
  deps: QuestionDeps,
  current: number | null,
): Promise<number> {
  if (current !== null) return current;
  const { id } = await deps.api.createConversation();
  const conversation = { id, title: null, lastMessageAt: '', messages: [] };
  deps.dispatch({ type: 'loaded', conversation });
  return id;
}

/** Depois do primeiro evento a pergunta já está gravada: o fim é corte, não recusa. */
function failureAction(error: unknown, streamed: boolean): ChatAction {
  if (streamed) return { type: 'ended' };
  const message = error instanceof ApiError ? error.message : OFFLINE_MESSAGE;
  return { type: 'rejected', message };
}

interface Question {
  current: number | null;
  text: string;
  signal: AbortSignal;
}

type StreamListener = Parameters<typeof askAssistant>[3];

async function streamQuestion(
  deps: QuestionDeps,
  question: Question,
  onEvent: StreamListener,
): Promise<void> {
  const id = await conversationFor(deps, question.current);
  deps.dispatch({ type: 'asked', text: question.text });
  await askAssistant(deps.open, id, question.text, onEvent, question.signal);
  deps.dispatch({ type: 'ended' });
}

/** Repassa cada evento ao redutor e lembra se algum chegou. */
function streamTracker(dispatch: Dispatch<ChatAction>) {
  let streamed = false;
  const onEvent: StreamListener = (event) => {
    streamed = true;
    dispatch({ type: 'event', event });
  };
  return { onEvent, streamed: () => streamed };
}

async function sendQuestion(
  deps: QuestionDeps,
  question: Question,
): Promise<boolean> {
  const tracker = streamTracker(deps.dispatch);
  try {
    await streamQuestion(deps, question, tracker.onEvent);
    return true;
  } catch (error) {
    if (question.signal.aborted) return true;
    const action = failureAction(error, tracker.streamed());
    deps.dispatch(action);
    return action.type !== 'rejected';
  }
}

/** Um stream por vez: pedir o próximo sinal cancela o anterior; desmontar cancela o último. */
function useAbortSlot(): () => AbortSignal {
  const current = useRef<AbortController | null>(null);
  useEffect(() => () => current.current?.abort(), []);
  return useCallback(() => {
    current.current?.abort();
    current.current = new AbortController();
    return current.current.signal;
  }, []);
}

/** A conversa gravada vira `loaded`; a que não abre (404, rede) vira o erro na tela. */
const loadAction = (api: AssistantApi, id: number): Promise<ChatAction> =>
  api.readConversation(id).then(
    (conversation): ChatAction => ({ type: 'loaded', conversation }),
    (error: unknown): ChatAction => ({
      type: 'rejected',
      message: errorMessage(error),
    }),
  );

/** Abrir uma conversa gravada ou limpar a tela, cancelando a resposta em andamento. */
function useConversationSwitch(
  api: AssistantApi,
  dispatch: Dispatch<ChatAction>,
  nextSignal: () => AbortSignal,
) {
  const select = useCallback(
    async (id: number) => {
      nextSignal();
      dispatch(await loadAction(api, id));
    },
    [api, dispatch, nextSignal],
  );
  const clear = useCallback(() => {
    nextSignal();
    dispatch({ type: 'cleared' });
  }, [dispatch, nextSignal]);
  return { select, clear };
}

/**
 * Conversa da aba Assistente: carrega, limpa e pergunta, traduzindo o stream em ações do `chatReducer`.
 *
 * @example const { chat, ask } = useAssistantChat(createAssistantApi(api), open); await ask('quanto pão pedir?');
 */
export function useAssistantChat(
  api: AssistantApi,
  open: EventStreamOpener,
): AssistantChat {
  const [chat, dispatch] = useReducer(chatReducer, EMPTY_CHAT);
  const nextSignal = useAbortSlot();
  const { select, clear } = useConversationSwitch(api, dispatch, nextSignal);
  const click = useCardClicks(api, dispatch, nextSignal);
  const { conversationId: current } = chat;
  const ask = useCallback(
    (text: string) =>
      sendQuestion(
        { api, open, dispatch },
        { current, text, signal: nextSignal() },
      ),
    [api, open, current, nextSignal],
  );
  return { chat, select, clear, ask, click };
}
