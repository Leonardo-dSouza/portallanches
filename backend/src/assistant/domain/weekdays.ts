import { shiftBusinessDate, weekdayOf } from '../../closing/business-date.js';

/** Índice = dia da semana de `weekdayOf` (0 = domingo); sem acento, como o modelo escreve no enum. */
export const WEEKDAY_NAMES = [
  'domingo',
  'segunda',
  'terca',
  'quarta',
  'quinta',
  'sexta',
  'sabado',
] as const;

export type WeekdayName = (typeof WEEKDAY_NAMES)[number];

/**
 * Nome do dia da semana.
 *
 * @example weekdayName(5) // 'sexta'
 */
export function weekdayName(weekday: number): WeekdayName {
  return WEEKDAY_NAMES[weekday];
}

/** Com acento, para o texto dos cartões (o enum do modelo vai sem). */
const ACCENTED: Record<string, string> = { terca: 'terça', sabado: 'sábado' };

/**
 * Nome do dia da semana como se escreve.
 *
 * @example weekdayLabel('terca') // 'terça'
 */
export function weekdayLabel(name: string): string {
  return ACCENTED[name] ?? name;
}

/**
 * Próxima data desse dia da semana, hoje incluso.
 *
 * @example nextDateOf('sexta', '2026-12-16') // '2026-12-18'
 */
export function nextDateOf(name: WeekdayName, today: string): string {
  const ahead = (WEEKDAY_NAMES.indexOf(name) - weekdayOf(today) + 7) % 7;
  return shiftBusinessDate(today, ahead);
}
