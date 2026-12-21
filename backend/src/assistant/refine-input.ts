import { BadRequestException } from '@nestjs/common';
import { parseDateRange } from '../closing/business-date.js';
import {
  parseNonNegativeInt,
  parseObject,
  parseText,
} from '../common/input-parsers.js';
import { describeReceived } from '../common/received-value.js';

/** Clique num botão de cartão: qual cartão da mensagem, qual opção e, no "Outro período…", as datas. */
export type RefineBody = {
  cardIndex: number;
  optionId: string;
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
  const cardIndex = parseNonNegativeInt(raw.cardIndex, 'cardIndex');
  const optionId = parseText(raw.optionId, 'optionId', OPTION_ID_MAX_LENGTH);
  if (raw.periodo === undefined) return { cardIndex, optionId };
  return { cardIndex, optionId, periodo: parsePeriod(raw.periodo) };
}
