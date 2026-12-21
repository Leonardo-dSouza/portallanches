import type { Dispatch } from 'react';
import type { AssistantApi } from '../api/assistant-api';
import type { ChatAction } from './chat-state';

interface ConversationDeps {
  api: Pick<AssistantApi, 'createConversation'>;
  dispatch: Dispatch<ChatAction>;
}

/**
 * A conversa aberta, ou uma nova criada agora (a tela abre vazia e só cria no backend no primeiro envio).
 *
 * @example const id = await ensureConversation({ api, dispatch }, chat.conversationId);
 */
export async function ensureConversation(
  deps: ConversationDeps,
  current: number | null,
): Promise<number> {
  if (current !== null) return current;
  const { id } = await deps.api.createConversation();
  const conversation = { id, title: null, lastMessageAt: '', messages: [] };
  deps.dispatch({ type: 'loaded', conversation });
  return id;
}
