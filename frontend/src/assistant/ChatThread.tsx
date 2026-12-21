import { useEffect, useRef } from 'react';
import { EmptyState } from '../components/EmptyState';
import type { ChatState } from './chat-state';
import {
  MessageBubble,
  PendingBubble,
  type MessageActions,
} from './MessageBubble';

/** Mantém o fim da conversa à vista quando chega mensagem ou texto novo. */
function useScrollToEnd(chat: ChatState) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'end' });
  }, [chat.entries.length, chat.pending, chat.error]);
  return end;
}

function Messages({
  chat,
  actions,
}: {
  chat: ChatState;
  actions: MessageActions;
}) {
  return (
    <ol className="assistant-messages" aria-label="Conversa">
      {chat.entries.map((entry, index) => (
        <MessageBubble
          key={entry.id ?? `nova-${index}`}
          entry={entry}
          actions={actions}
        />
      ))}
      {chat.pending && <PendingBubble pending={chat.pending} />}
    </ol>
  );
}

const EMPTY_HINT =
  'Vendas, consumo de insumos, estoque, custos, compras e fiado. Por exemplo: quanto pão pedir para sexta e sábado?';

/** Cliques, rastro e hoje; "ocupado" sai da própria conversa (resposta correndo). */
export type ThreadActions = Omit<MessageActions, 'busy'>;

/**
 * A conversa aberta: mensagens, resposta em andamento e o erro da última pergunta ou clique.
 *
 * @example <ChatThread chat={chat} actions={{ onOption: click, onPin: pin, loadTrace: api.trace, today }} />
 */
export function ChatThread({
  chat,
  actions: thread,
}: {
  chat: ChatState;
  actions: ThreadActions;
}) {
  const end = useScrollToEnd(chat);
  const empty = chat.entries.length === 0 && !chat.pending;
  const actions = { ...thread, busy: chat.pending !== null };
  return (
    <div className="assistant-thread">
      {empty ? (
        <EmptyState title="Pergunte sobre a lanchonete" hint={EMPTY_HINT} />
      ) : (
        <Messages chat={chat} actions={actions} />
      )}
      {chat.error && (
        <p role="alert" className="assistant-error">
          {chat.error}
        </p>
      )}
      <div ref={end} />
    </div>
  );
}
