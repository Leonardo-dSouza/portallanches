import type {
  ConversationMessage,
  MessageRole,
} from '../contracts/conversation.js';

/** O modelo vê só as últimas 10 mensagens (decisão do dono de 10/12: conversas curtas e baratas). */
export const CONVERSATION_WINDOW = 10;

export type WindowMessage = { role: MessageRole; content: string };

/**
 * Últimas mensagens que vão para o modelo, sempre começando por uma pergunta (a API exige que a
 * primeira seja do usuário). Vai o texto mostrado: resposta trocada pelo aviso não volta ao modelo.
 *
 * @example conversationWindow(messages).at(-1) // { role: 'USER', content: 'quanto pão pedir?' }
 */
export function conversationWindow(
  messages: readonly ConversationMessage[],
): WindowMessage[] {
  const recent = messages.slice(-CONVERSATION_WINDOW);
  const firstQuestion = recent.findIndex((item) => item.role === 'USER');
  if (firstQuestion < 0) return [];
  return recent
    .slice(firstQuestion)
    .map(({ role, content }) => ({ role, content }));
}
