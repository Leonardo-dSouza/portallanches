import { useCallback, useEffect, useState } from 'react';
import type { AssistantApi } from '../api/assistant-api';
import type { ConversationSummary } from '../api/assistant-types';

export interface ConversationList {
  /** Nulo enquanto carrega. */
  conversations: ConversationSummary[] | null;
  refresh(): Promise<void>;
  remove(id: number): Promise<void>;
}

/** Falha ao listar deixa a lista vazia: a conversa aberta continua funcionando. */
const listOrEmpty = (api: AssistantApi): Promise<ConversationSummary[]> =>
  api.listConversations().catch(() => []);

type ListSetter = (conversations: ConversationSummary[]) => void;

/** Primeira carga; a resposta que chega depois de sair da aba é descartada. */
function useInitialList(api: AssistantApi, setConversations: ListSetter) {
  useEffect(() => {
    let active = true;
    void listOrEmpty(api).then((loaded) => active && setConversations(loaded));
    return () => {
      active = false;
    };
  }, [api, setConversations]);
}

/**
 * Lista das conversas do dono, mais recente primeiro.
 *
 * @example const list = useConversationList(assistantApi); await list.remove(3);
 */
export function useConversationList(api: AssistantApi): ConversationList {
  const [conversations, setConversations] = useState<
    ConversationSummary[] | null
  >(null);
  useInitialList(api, setConversations);
  const refresh = useCallback(
    async () => setConversations(await listOrEmpty(api)),
    [api],
  );
  const remove = useCallback(
    async (id: number) => {
      await api.deleteConversation(id);
      await refresh();
    },
    [api, refresh],
  );
  return { conversations, refresh, remove };
}
