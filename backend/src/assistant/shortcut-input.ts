import { BadRequestException } from '@nestjs/common';
import {
  parseId,
  parseNonNegativeInt,
  parseObject,
  parseText,
} from '../common/input-parsers.js';

/** Até 40 letras: o botão fica acima do campo da pergunta (spec da Etapa 1.5, seção 13). */
const LABEL_MAX_LENGTH = 40;

/** Fixar um cartão de uma resposta; sem `label`, o cabeçalho do cartão. */
export type ShortcutBody = {
  messageId: number;
  cardIndex: number;
  label?: string;
};

function labelOf(raw: unknown): string {
  const size = typeof raw === 'string' ? raw.trim().length : 0;
  if (size > LABEL_MAX_LENGTH) {
    throw new BadRequestException(
      `Campo "label" inválido: recebido texto com ${size} caracteres, esperado de 1 a ${LABEL_MAX_LENGTH}`,
    );
  }
  return parseText(raw, 'label', LABEL_MAX_LENGTH);
}

/**
 * Corpo do POST que fixa um cartão.
 *
 * @example parseShortcutBody({ messageId: 42, cardIndex: 0, label: 'Cocas' })
 */
export function parseShortcutBody(body: unknown): ShortcutBody {
  const raw = parseObject(body, 'pergunta salva');
  const messageId = parseId(raw.messageId, 'messageId');
  const cardIndex = parseNonNegativeInt(raw.cardIndex, 'cardIndex');
  if (raw.label === undefined) return { messageId, cardIndex };
  return { messageId, cardIndex, label: labelOf(raw.label) };
}

/**
 * Corpo do PATCH (renomear): o rótulo novo, aparado, até 40 letras.
 *
 * @example parseShortcutLabel({ label: ' Pão do dia ' }) // 'Pão do dia'
 */
export function parseShortcutLabel(body: unknown): string {
  return labelOf(parseObject(body, 'pergunta salva').label);
}

/**
 * Corpo do POST que roda a pergunta salva: em qual conversa.
 *
 * @example parseShortcutRun({ conversationId: 3 }) // { conversationId: 3 }
 */
export function parseShortcutRun(body: unknown): { conversationId: number } {
  const raw = parseObject(body, 'pergunta salva a rodar');
  return { conversationId: parseId(raw.conversationId, 'conversationId') };
}
