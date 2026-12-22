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

/**
 * Marca do texto do cartão na janela: a tabela foi mostrada pelo sistema, não escrita pelo modelo. Sem ela o
 * modelo via a tabela como fala dele e passava a copiá-la no fim da resposta nova (regressão 2026-12-21).
 */
export const CARD_ON_SCREEN = '[Cartão na tela]';

/**
 * Tira a marca que o modelo às vezes copia, com o pedaço de tabela que vem depois dela (visto pelo dono em
 * 2026-12-22, apesar da instrução). Marca no começo: só ela sai, porque o resto é a resposta.
 *
 * @example withoutCardMark('Foram 7 pedidos.\n\n[Cartão na tela]\nResumo das vendas') // 'Foram 7 pedidos.'
 */
export function withoutCardMark(text: string): string {
  const [answer, ...copied] = text.split(CARD_ON_SCREEN);
  if (copied.length === 0) return text;
  return answer.trim() || copied.join('').trim();
}

const onScreen = (text: string): string => `${CARD_ON_SCREEN}\n${text}`;

/** Resposta com cartão leva o texto dele junto ("e a 2L?" entende a tabela); a nascida de clique só tem o cartão. */
function windowContent(message: ConversationMessage): string {
  const texts = message.cards.map(cardText);
  const spoken = texts.includes(message.content)
    ? []
    : [withoutCardMark(message.content)];
  return [...spoken, ...texts.map(onScreen)].join('\n\n');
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
