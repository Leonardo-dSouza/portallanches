import type {
  ConversationMessage,
  MessageRole,
} from '../contracts/conversation.js';
import { cardText } from './card-text.js';

/** O modelo vê só as últimas 10 mensagens (decisão do dono de 10/12: conversas curtas e baratas). */
export const CONVERSATION_WINDOW = 10;

export type WindowMessage = { role: MessageRole; content: string };

/**
 * A janela e as evidências que saem dela: perguntas do dono e texto dos cartões gravados (nunca o texto do
 * modelo, risco 2 da Etapa 1.5).
 */
export type ConversationWindow = {
  messages: WindowMessage[];
  questions: string[];
  cardTexts: string[];
};

/** Resposta com cartão leva o texto dele junto ("e a 2L?" entende a tabela); a nascida de clique já é o texto. */
function windowContent(message: ConversationMessage): string {
  const texts = message.cards
    .map(cardText)
    .filter((text) => text !== message.content);
  return [message.content, ...texts].join('\n\n');
}

const isQuestion = (message: ConversationMessage): boolean =>
  message.role === 'USER';

/**
 * Últimas mensagens que vão para o modelo, sempre começando por uma pergunta (a API exige que a
 * primeira seja do usuário). Vai o texto mostrado: resposta trocada pelo aviso não volta ao modelo.
 *
 * @example conversationWindow(messages).messages.at(-1) // { role: 'USER', content: 'quanto pão pedir?' }
 */
export function conversationWindow(
  messages: readonly ConversationMessage[],
): ConversationWindow {
  const recent = messages.slice(-CONVERSATION_WINDOW);
  const firstQuestion = recent.findIndex(isQuestion);
  if (firstQuestion < 0) return { messages: [], questions: [], cardTexts: [] };
  const kept = recent.slice(firstQuestion);
  return {
    messages: kept.map((item) => ({
      role: item.role,
      content: windowContent(item),
    })),
    questions: kept.filter(isQuestion).map((item) => item.content),
    cardTexts: kept.flatMap((item) => item.cards.map(cardText)),
  };
}
