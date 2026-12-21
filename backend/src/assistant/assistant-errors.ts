import {
  HttpException,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ERROR_MESSAGES } from './constants/assistant-instructions.js';
import type { AssistantErrorCode } from './contracts/assistant-run.js';
import type { AssistantStreamEvent } from './contracts/stream-events.js';
import type { ToolOutcome } from './toolkit/assistant-toolkit.js';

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

/**
 * Resposta que não existe ou é de conversa alheia: some como 404, igual à conversa.
 *
 * @example throw answerNotFound(42)
 */
export const answerNotFound = (messageId: number) =>
  new NotFoundException(
    `Mensagem ${messageId} não encontrada: esperado o id de uma resposta do assistente numa conversa sua`,
  );

/**
 * Cartão sem passo de origem (os passos somem em 90 dias): não há o que refazer.
 *
 * @example throw staleQuery(42)
 */
export const staleQuery = (messageId: number) =>
  new NotFoundException(
    `Mensagem ${messageId}: consulta antiga; pergunte de novo (os passos guardados somem em 90 dias)`,
  );

/**
 * Clique que não serve (cartão, opção, apelido, período): 422 com o que veio e o que se espera.
 *
 * @example throw refineRejection('Opção "ontem" não existe no cartão 0: esperado uma de [esta_semana]')
 */
export const refineRejection = (message: string) =>
  new UnprocessableEntityException(message);

/**
 * Ferramenta que recusou a entrada refeita (422 com a mensagem dela) ou cuja leitura caiu (503, sem detalhe).
 *
 * @example throw toolRejection({ ok: false, cause: 'input', error: 'Insumo 99 não existe: ...', ... })
 */
export function toolRejection(
  failure: Extract<ToolOutcome, { ok: false }>,
): HttpException {
  if (failure.cause === 'input') return refineRejection(failure.error);
  return new ServiceUnavailableException(
    `Falha ao consultar ${failure.label} agora: tente de novo em instantes`,
  );
}

/**
 * Pergunta salva que não existe ou é de outro usuário: some como 404.
 *
 * @example throw shortcutNotFound(5)
 */
export const shortcutNotFound = (id: number) =>
  new NotFoundException(
    `Pergunta salva ${id} não encontrada: esperado o id de uma pergunta salva sua`,
  );
