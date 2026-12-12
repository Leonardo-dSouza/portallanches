import { weekdayOf } from '../../closing/business-date.js';
import { weekdayName } from './weekdays.js';

const FULL_WEEKDAY = {
  domingo: 'domingo',
  segunda: 'segunda-feira',
  terca: 'terça-feira',
  quarta: 'quarta-feira',
  quinta: 'quinta-feira',
  sexta: 'sexta-feira',
  sabado: 'sábado',
} as const;

/**
 * Contexto que muda por pergunta (fica fora do trecho em cache): o dia de negócio de hoje.
 *
 * @example assistantContext('2026-12-11') // 'Hoje é sexta-feira, 11/12/2026 (2026-12-11).'
 */
export function assistantContext(today: string): string {
  const [year, month, day] = today.split('-');
  const weekday = FULL_WEEKDAY[weekdayName(weekdayOf(today))];
  return `Hoje é ${weekday}, ${day}/${month}/${year} (${today}).`;
}
