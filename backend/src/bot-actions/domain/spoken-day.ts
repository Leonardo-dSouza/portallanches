import { BadRequestException } from '@nestjs/common';
import { shiftBusinessDate } from '../../closing/business-date.js';
import { latestDate } from '../../common/latest-date.js';

/** O dia como foi dito: a data, ou quantas noites antes da noite em andamento. */
export type SpokenDay = { day: number; month: number } | { nightsAgo: number };

const DAY =
  /(?<!\p{L})(?:(?:de\s+)?(hoje|ontem|anteontem)(?!\p{L})|(?:no\s+)?dia\s+(\d{1,2})\/(\d{1,2})(?!\d))/iu;
const NIGHTS_AGO: Readonly<Record<string, number>> = {
  hoje: 0,
  ontem: 1,
  anteontem: 2,
};

/**
 * Tira o dia do texto, para "coca ontem" não virar o nome do item nem cair na noite de hoje.
 *
 * @example takeDay('gelo 20 ontem') // { rest: 'gelo 20  ', day: { nightsAgo: 1 } }
 */
export function takeDay(text: string): { rest: string; day: SpokenDay | null } {
  const match = DAY.exec(text);
  if (!match) return { rest: text, day: null };
  const [found, word, day, month] = match;
  const end = match.index + found.length;
  return {
    rest: `${text.slice(0, match.index)} ${text.slice(end)}`,
    day: word
      ? { nightsAgo: NIGHTS_AGO[word.toLowerCase()] }
      : { day: Number(day), month: Number(month) },
  };
}

/**
 * A noite de que se fala. "Ontem" é a anterior à que está em andamento, também depois da meia-noite; o resumo
 * mostra qual ficou. Lança 400 se o dia não existe.
 *
 * @example nightOfDay({ nightsAgo: 1 }, '2026-12-30') // '2026-12-29'
 */
export function nightOfDay(day: SpokenDay | null, tonight: string): string {
  if (!day) return tonight;
  if ('nightsAgo' in day) return shiftBusinessDate(tonight, -day.nightsAgo);
  const date = latestDate(day, tonight);
  if (date) return date;
  throw new BadRequestException('Esse dia não existe. Exemplo: dia 29/12');
}
