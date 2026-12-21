import { useState } from 'react';
import { toDateKey } from '../history/date-keys';
import type { AssistantApi } from '../api/assistant-api';
import type { ConversationSummary } from '../api/assistant-types';
import type { EventStreamOpener } from '../api/event-stream';
import { AliasList } from './AliasList';
import { ChatThread, type ThreadActions } from './ChatThread';
import { Composer } from './Composer';
import { ConversationList } from './ConversationList';
import { RemoveConversationDialog } from './RemoveConversationDialog';
import { ShortcutBar } from './ShortcutBar';
import { useAliases, type Aliases } from './use-aliases';
import { useAssistantChat, type AssistantChat } from './use-assistant-chat';
import type { CardClick } from './use-card-clicks';
import {
  useConversationList,
  type ConversationList as ConversationListState,
} from './use-conversation-list';
import { useShortcuts } from './use-shortcuts';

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

/** Depois de cada pergunta ou clique a lista recarrega (título e ordem mudam). */
function useRefreshing<A extends unknown[]>(
  run: (...args: A) => Promise<boolean>,
  list: ConversationListState,
) {
  return async (...args: A) => {
    const done = await run(...args);
    void list.refresh();
    return done;
  };
}

/** Clique nos cartões: depois de um "Lembrar que…" a lista de apelidos relê. */
function useClicks(assistant: AssistantChat, aliases: Aliases): CardClick {
  return async (messageId, cardIndex, option, periodo) => {
    const done = await assistant.click(messageId, cardIndex, option, periodo);
    if (done && option.kind === 'remember_alias') void aliases.refresh();
    return done;
  };
}

/** Junta a lista, a conversa, as perguntas salvas e os apelidos. */
function useWorkspace(api: AssistantApi, open: EventStreamOpener) {
  const list = useConversationList(api);
  const assistant = useAssistantChat(api, open);
  const aliases = useAliases(api);
  const saved = useShortcuts(api);
  const [today] = useState(() => toDateKey(new Date()));
  const thread: ThreadActions = {
    onOption: useRefreshing(useClicks(assistant, aliases), list),
    onPin: saved.pin,
    loadTrace: api.trace,
    today,
  };
  const listProps = {
    conversations: list.conversations,
    activeId: assistant.chat.conversationId,
    onSelect: (id: number) => void assistant.select(id),
    onNew: assistant.clear,
  };
  return { list, assistant, aliases, saved, thread, listProps };
}

type Workspace = ReturnType<typeof useWorkspace>;

function ChatColumn({ workspace }: { workspace: Workspace }) {
  const { assistant, saved, thread, list } = workspace;
  const busy = assistant.chat.pending !== null;
  const run = useRefreshing(assistant.runShortcut, list);
  return (
    <div className="assistant-chat">
      <ChatThread chat={assistant.chat} actions={thread} />
      <ShortcutBar
        shortcuts={saved.shortcuts}
        error={saved.error}
        busy={busy}
        onRun={(shortcut) => void run(shortcut)}
        onRename={saved.rename}
        onRemove={saved.remove}
      />
      <Composer busy={busy} onAsk={useRefreshing(assistant.ask, list)} />
    </div>
  );
}

/**
 * A aba ligada: lista de conversas e apelidos, conversa aberta, perguntas salvas e o campo da pergunta. Abre
 * sempre numa conversa nova.
 *
 * @example <AssistantWorkspace api={assistantApi} open={openStream} />
 */
export function AssistantWorkspace({ api, open }: AssistantWorkspaceProps) {
  const workspace = useWorkspace(api, open);
  const removal = useRemoval(workspace.list, workspace.assistant);
  return (
    <div className="assistant-workspace">
      <div className="assistant-side">
        <ConversationList
          {...workspace.listProps}
          onRemove={removal.setRemoving}
        />
        <AliasList
          aliases={workspace.aliases.aliases}
          onRemove={(id) => void workspace.aliases.remove(id)}
        />
      </div>
      <ChatColumn workspace={workspace} />
      <RemovalDialog removal={removal} />
    </div>
  );
}
