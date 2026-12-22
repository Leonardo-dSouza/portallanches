/** Conversa parada há mais que isso é apagada (decisão do dono de 10/12: conversas curtas). */
export const CONVERSATION_RETENTION_DAYS = 90;

/** No WhatsApp a conversa é uma só para o dono; parada há mais que isso, a pergunta seguinte abre outra. */
export const CONVERSATION_IDLE_MS = 6 * 60 * 60 * 1000;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Última mensagem antes deste instante = conversa parada demais, apagada ao abrir uma nova.
 *
 * @example idleCutoff(new Date('2026-12-11T22:00:00Z')) // 2026-09-12T22:00:00Z
 */
export function idleCutoff(now: Date): Date {
  return new Date(now.getTime() - CONVERSATION_RETENTION_DAYS * DAY_MS);
}
