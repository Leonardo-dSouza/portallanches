import type { ConversationSummary } from '../api/assistant-types';

export const UNTITLED_CONVERSATION = 'Conversa sem pergunta';

/**
 * Título da conversa na lista e no diálogo (nulo até a primeira pergunta).
 *
 * @example titleOf({ id: 1, title: null, channel: 'TAB', lastMessageAt: '' }) // 'Conversa sem pergunta'
 */
export const titleOf = (conversation: ConversationSummary): string =>
  conversation.title ?? UNTITLED_CONVERSATION;
