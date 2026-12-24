import type { OrderWaitLimits } from '../../api/types';

/** Em preparo há pouco, demorando (amarelo) ou atrasado (vermelho). */
export type WaitLevel = 'ok' | 'slow' | 'late';

/**
 * O limite conta a partir do minuto igual: com 30 e 50, 30 min já é amarelo e 50 já é vermelho.
 *
 * @example waitLevel(order.statusChangedAt, now, { slowMinutes: 30, lateMinutes: 50 }) // 'slow'
 */
export function waitLevel(
  since: string,
  now: Date,
  limits: OrderWaitLimits,
): WaitLevel {
  const minutes = Math.floor((now.getTime() - Date.parse(since)) / 60_000);
  if (minutes >= limits.lateMinutes) return 'late';
  return minutes >= limits.slowMinutes ? 'slow' : 'ok';
}
