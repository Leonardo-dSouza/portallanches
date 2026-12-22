import { HttpException } from '@nestjs/common';
import type { ChatNotice } from './assistant.api.js';
import { QUESTION_MAX_LENGTH } from './ask-input.js';

const TOO_LONG = `Pergunta longa demais: mande em até ${QUESTION_MAX_LENGTH} caracteres.`;
const UNREADABLE = 'Não entendi a mensagem. Escreva a pergunta em texto.';
const STALE = 'Consulta antiga: pergunte de novo.';
const TRY_AGAIN = 'Não consegui consultar agora. Tente de novo em instantes.';

export const noticeOf = (text: string): ChatNotice => ({
  kind: 'notice',
  text,
});

/** Recusa com código nosso (ocupado, limite do dia, desligado) já traz o texto da aba. */
function codedMessage(error: HttpException): string | null {
  const body = error.getResponse();
  if (typeof body !== 'object' || !('code' in body)) return null;
  return 'message' in body && typeof body.message === 'string'
    ? body.message
    : null;
}

/**
 * Recusa da pergunta como texto para o dono. Erro que não é recusa (banco fora) sobe: quem chamou decide.
 *
 * @example askNotice(error, 'a'.repeat(1001)).text // 'Pergunta longa demais: mande em até 1000 caracteres.'
 */
export function askNotice(error: unknown, question: string): ChatNotice {
  if (!(error instanceof HttpException)) throw error;
  const coded = codedMessage(error);
  if (coded) return noticeOf(coded);
  if (error.getStatus() !== 400) return noticeOf(TRY_AGAIN);
  const tooLong = question.trim().length > QUESTION_MAX_LENGTH;
  return noticeOf(tooLong ? TOO_LONG : UNREADABLE);
}

/**
 * Recusa da escolha do menu como texto para o dono: a mensagem técnica do refino não serve no celular.
 *
 * @example choiceNotice(staleQuery(42)).text // 'Consulta antiga: pergunte de novo.'
 */
export function choiceNotice(error: unknown): ChatNotice {
  if (!(error instanceof HttpException)) throw error;
  const fallback = error.getStatus() === 404 ? STALE : TRY_AGAIN;
  return noticeOf(codedMessage(error) ?? fallback);
}
