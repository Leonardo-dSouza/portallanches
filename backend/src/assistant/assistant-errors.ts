import { HttpException, NotFoundException } from '@nestjs/common';
import { ERROR_MESSAGES } from './constants/assistant-instructions.js';
import type { AssistantErrorCode } from './contracts/assistant-run.js';
import type { AssistantStreamEvent } from './contracts/stream-events.js';

/**
 * Conversa que não existe ou é de outro usuário: as duas somem como 404 (como no Stardust).
 *
 * @example throw conversationNotFound(12)
 */
export const conversationNotFound = (conversationId: number) =>
  new NotFoundException(
    `Conversa ${conversationId} não encontrada: esperado o id de uma conversa sua`,
  );

/**
 * Recusa antes do stream: desligado é 503; uma por vez e cota do dia são 429. O corpo leva o código estável.
 *
 * @example throw assistantRejection('ASSISTANT_BUSY') // 429 { code: 'ASSISTANT_BUSY', message: '...' }
 */
export function assistantRejection(code: AssistantErrorCode): HttpException {
  const status = code === 'ASSISTANT_DISABLED' ? 503 : 429;
  const body = { statusCode: status, code, message: ERROR_MESSAGES[code] };
  return new HttpException(body, status);
}

/**
 * Erro dentro do stream (depois dos cabeçalhos): o mesmo código e a mesma mensagem fixa da recusa.
 *
 * @example writer.send(errorEvent('ASSISTANT_TIMEOUT'))
 */
export const errorEvent = (code: AssistantErrorCode): AssistantStreamEvent => ({
  type: 'error',
  code,
  message: ERROR_MESSAGES[code],
});
