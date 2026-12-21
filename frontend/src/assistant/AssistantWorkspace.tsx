import { useState } from 'react';
import { toDateKey } from '../history/date-keys';
import type { AssistantApi } from '../api/assistant-api';
import type { ConversationSummary } from '../api/assistant-types';
import type { EventStreamOpener } from '../api/event-stream';
import { ChatThread } from './ChatThread';
import { Composer } from './Composer';
import { ConversationList } from './ConversationList';
import { RemoveConversationDialog } from './RemoveConversationDialog';
import { useAssistantChat, type AssistantChat } from './use-assistant-chat';
import type { CardClick } from './use-card-clicks';
import {
  useConversationList,
  type ConversationList as ConversationListState,
} from './use-conversation-list';

interface AssistantWorkspaceProps {
  api: AssistantApi;
  open: EventStreamOpener;
}

type Removal = ReturnType<typeof useRemoval>;

/** Apagar a conversa aberta limpa a tela; apagar outra só tira da lista. */
function useRemoval(list: ConversationListState, assistant: AssistantChat) {
  const [removing, setRemoving] = useState<ConversationSummary | null>(null);
  const confirm = async () => {
    if (!removing) return;
    setRemoving(null);
    if (removing.id === assistant.chat.conversationId) assistant.clear();
    await list.remove(removing.id);
  };
  return { removing, setRemoving, confirm };
}

function RemovalDialog({ removal }: { removal: Removal }) {
  if (!removal.removing) return null;
  return (
    <RemoveConversationDialog
      conversation={removal.removing}
      onConfirm={() => void removal.confirm()}
      onClose={() => removal.setRemoving(null)}
    />
  );
}

/** Junta a lista e a conversa: a lista recarrega depois de cada pergunta (título e ordem mudam). */
function useWorkspace(api: AssistantApi, open: EventStreamOpener) {
  const list = useConversationList(api);
  const assistant = useAssistantChat(api, open);
  const removal = useRemoval(list, assistant);
  const ask = async (text: string) => {
    const accepted = await assistant.ask(text);
    void list.refresh();
    return accepted;
  };
  const click: CardClick = async (...args) => {
    const done = await assistant.click(...args);
    void list.refresh();
    return done;
  };
  const listProps = {
    conversations: list.conversations,
    activeId: assistant.chat.conversationId,
    onSelect: (id: number) => void assistant.select(id),
    onNew: assistant.clear,
    onRemove: removal.setRemoving,
  };
  return { listProps, chat: assistant.chat, ask, click, removal };
}

/**
 * A aba ligada: lista de conversas, conversa aberta e o campo da pergunta. Abre sempre numa conversa nova.
 *
 * @example <AssistantWorkspace api={assistantApi} open={openStream} />
 */
export function AssistantWorkspace({ api, open }: AssistantWorkspaceProps) {
  const { listProps, chat, ask, click, removal } = useWorkspace(api, open);
  const [today] = useState(() => toDateKey(new Date()));
  return (
    <div className="assistant-workspace">
      <ConversationList {...listProps} />
      <div className="assistant-chat">
        <ChatThread chat={chat} onOption={click} today={today} />
        <Composer busy={chat.pending !== null} onAsk={ask} />
      </div>
      <RemovalDialog removal={removal} />
    </div>
  );
}
