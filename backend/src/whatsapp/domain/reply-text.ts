// Texto da resposta no WhatsApp: a frase da resposta ou a tabela pedida, com as opções numeradas.
import type {
  ChatAnswer,
  ChatMenuEntry,
} from '../../assistant/assistant.api.js';
import { phoneCard } from './card-layout.js';

/** Limite da Meta para o corpo de um texto. */
export const MESSAGE_MAX_LENGTH = 4096;
/** Mais que isso inunda a conversa e gasta a cota grátis; a lista inteira fica na aba. */
export const REPLY_MAX_MESSAGES = 3;

const CUT_NOTICE = 'Lista completa na aba Assistente.';

type Cut = { head: string; rest: string };

const joinBlocks = (blocks: (string | null)[]): string =>
  blocks.filter(Boolean).join('\n\n');

function menuText(menu: ChatMenuEntry[]): string | null {
  if (menu.length === 0) return null;
  const lines = menu.map((entry, index) => `${index + 1}. ${entry.label}`);
  return ['Responda com o número:', ...lines].join('\n');
}

const unverifiedText = (values: string[]): string | null =>
  values.length > 0 ? `⚠ não conferido: ${values.join(', ')}` : null;

/** Sem quebra de linha até o limite, corta no limite, recuando um passo se ele cair no meio de um emoji. */
function hardCutAt(text: string, limit: number): number {
  return /[\uD800-\uDBFF]/.test(text[limit - 1]) ? limit - 1 : limit;
}

/** O fim da última linha que cabe. Uma linha em itálico completa a de cima (o item da nota), e as duas vão juntas. */
function lastLineEnd(text: string, limit: number): number {
  const lineEnd = text.lastIndexOf('\n', limit);
  if (lineEnd <= 0 || text[lineEnd + 1] !== '_') return lineEnd;
  const before = text.lastIndexOf('\n', lineEnd - 1);
  return before > 0 ? before : lineEnd;
}

function cutAtLine(text: string, limit: number): Cut {
  if (text.length <= limit) return { head: text, rest: '' };
  const lineEnd = lastLineEnd(text, limit);
  if (lineEnd <= 0) {
    const at = hardCutAt(text, limit);
    return { head: text.slice(0, at), rest: text.slice(at) };
  }
  const head = text.slice(0, lineEnd).trimEnd();
  return { head, rest: text.slice(lineEnd).replace(/^\n+/, '') };
}

/**
 * O texto inteiro em partes que cabem numa mensagem, cortadas no fim de uma linha.
 *
 * @example textParts('Resumo da nota') // ['Resumo da nota']
 */
export function textParts(text: string): string[] {
  const parts: string[] = [];
  let rest = text;
  while (rest) {
    const cut = cutAtLine(rest, MESSAGE_MAX_LENGTH);
    parts.push(cut.head);
    rest = cut.rest;
  }
  return parts;
}

/**
 * Mensagens da resposta, de 1 a 3: frase, cartões, valores sem fonte, menu e aviso. O menu e o aviso nunca são
 * cortados: se a tabela não couber, ela é que perde linhas.
 *
 * @example replyMessages(answer, null) // ['Você vendeu R$ 100,00.\n\nVendas · …\n\nResponda com o número:\n1. …']
 */
export function replyMessages(
  answer: ChatAnswer,
  warning: string | null,
): string[] {
  const { sentence, cardTexts, unverified, menu } = answer;
  const ending = joinBlocks([menuText(menu), warning]);
  const messages: string[] = [];
  let rest = joinBlocks([
    sentence,
    ...cardTexts.map(phoneCard),
    unverifiedText(unverified),
  ]);
  while (joinBlocks([rest, ending]).length > MESSAGE_MAX_LENGTH) {
    if (messages.length === REPLY_MAX_MESSAGES - 1) {
      return [...messages, lastWithCut(rest, ending)];
    }
    const cut = cutAtLine(rest, MESSAGE_MAX_LENGTH);
    messages.push(cut.head);
    rest = cut.rest;
  }
  const last = joinBlocks([rest, ending]);
  return last ? [...messages, last] : messages;
}

function lastWithCut(rest: string, ending: string): string {
  const closing = joinBlocks([CUT_NOTICE, ending]);
  const room = MESSAGE_MAX_LENGTH - closing.length - 2;
  return joinBlocks([cutAtLine(rest, room).head, closing]);
}

/**
 * Resposta ao número fora do menu.
 *
 * @example choiceRangeText(3) // 'Escolha de 1 a 3, ou faça outra pergunta.'
 */
export function choiceRangeText(count: number): string {
  const range = count === 1 ? '1' : `de 1 a ${count}`;
  return `Escolha ${range}, ou faça outra pergunta.`;
}
