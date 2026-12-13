import { BadRequestException } from '@nestjs/common';
import { parseObject } from '../common/input-parsers.js';

/** Pergunta de até 1000 caracteres (plano, "Minhas escolhas"). */
export const QUESTION_MAX_LENGTH = 1000;

// Quebra de linha e tab são do Shift+Enter e de texto colado; os outros caracteres de controle não.
// O no-control-regex é o objetivo aqui: a classe existe para achar caracteres de controle.
const FORBIDDEN_CONTROL =
  // oxlint-disable-next-line no-control-regex
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/u;

const invalid = (received: string) =>
  new BadRequestException(
    `Campo "text" inválido: recebido ${received}, esperado pergunta de 1 a ${QUESTION_MAX_LENGTH} caracteres sem caracteres de controle`,
  );

/**
 * Corpo do POST → pergunta aparada. A mensagem de erro diz o tamanho, nunca repete o texto.
 *
 * @example parseQuestion({ text: ' quanto pão pedir?\n' }) // 'quanto pão pedir?'
 */
export function parseQuestion(body: unknown): string {
  const raw = parseObject(body, 'pergunta').text;
  if (typeof raw !== 'string') throw invalid(typeof raw);
  const text = raw.trim();
  if (text.length === 0 || text.length > QUESTION_MAX_LENGTH) {
    throw invalid(`texto com ${text.length} caracteres`);
  }
  if (FORBIDDEN_CONTROL.test(text)) throw invalid('caractere de controle');
  return text;
}
