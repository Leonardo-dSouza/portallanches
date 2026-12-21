import { BadRequestException } from '@nestjs/common';
import { parseDateRange } from '../closing/business-date.js';
import {
  parseId,
  parseNonNegativeInt,
  parseObject,
  parseText,
} from '../common/input-parsers.js';
import { describeReceived } from '../common/received-value.js';

/** Qual cartão da mensagem e qual opção dele (refino e apelido conferem a mesma opção gravada). */
export type OptionClick = { cardIndex: number; optionId: string };

/** Clique num botão de cartão; no "Outro período…", com as datas. */
export type RefineBody = OptionClick & {
  periodo?: { de: string; ate: string };
};

// Ids de opção são curtos ('mes-2026-11', 'suggest-24', 'ultimos_3_meses').
const OPTION_ID_MAX_LENGTH = 40;

function parsePeriod(raw: unknown): { de: string; ate: string } {
  const period = raw as { de?: unknown; ate?: unknown } | null;
  if (typeof period?.de !== 'string' || typeof period.ate !== 'string') {
    throw new BadRequestException(
      `Campo "periodo" inválido: recebido ${describeReceived(raw)}, esperado { de: AAAA-MM-DD, ate: AAAA-MM-DD }`,
    );
  }
  const range = parseDateRange(period.de, period.ate);
  return { de: range.from, ate: range.to };
}

/**
 * Corpo do POST de refino. Datas inválidas ou intervalo acima de 366 dias são 400 com o que veio.
 *
 * @example parseRefineBody({ cardIndex: 0, optionId: 'custom', periodo: { de: '2026-11-05', ate: '2026-11-18' } })
 */
export function parseRefineBody(body: unknown): RefineBody {
  const raw = parseObject(body, 'clique numa opção');
  const click = parseClick(raw);
  if (raw.periodo === undefined) return click;
  return { ...click, periodo: parsePeriod(raw.periodo) };
}

function parseClick(raw: Record<string, unknown>): OptionClick {
  const cardIndex = parseNonNegativeInt(raw.cardIndex, 'cardIndex');
  const optionId = parseText(raw.optionId, 'optionId', OPTION_ID_MAX_LENGTH);
  return { cardIndex, optionId };
}

/**
 * Corpo do POST de apelido: a resposta e a opção "Lembrar que …" gravada nela.
 *
 * @example parseAliasBody({ messageId: 42, cardIndex: 0, optionId: 'remember' })
 */
export function parseAliasBody(
  body: unknown,
): OptionClick & { messageId: number } {
  const raw = parseObject(body, 'apelido a lembrar');
  return { messageId: parseId(raw.messageId, 'messageId'), ...parseClick(raw) };
}
