/** Título da conversa na lista: a primeira pergunta, numa linha, até 60 caracteres. */
export const TITLE_MAX_LENGTH = 60;

/**
 * Primeira pergunta → título (espaços e quebras de linha viram um espaço; corta com reticências).
 *
 * @example conversationTitle('quanto pão\\npedir para sexta?') // 'quanto pão pedir para sexta?'
 */
export function conversationTitle(question: string): string {
  const oneLine = question.replace(/\s+/g, ' ').trim();
  if (oneLine.length <= TITLE_MAX_LENGTH) return oneLine;
  return `${oneLine.slice(0, TITLE_MAX_LENGTH - 1).trimEnd()}…`;
}
