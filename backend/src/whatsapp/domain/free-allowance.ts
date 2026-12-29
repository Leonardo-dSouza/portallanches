import { toBusinessDate } from '../../closing/business-date.js';

/** A Meta dá 1.000 mensagens de serviço por mês; sem forma de pagamento, para de entregar depois delas. */
const WARN_AFTER = 800;
/** Daqui em diante as conversas perguntam só o indispensável. */
const SPARE_AFTER = 900;
/** Para antes das 1.000: depois delas um Confirmar gravaria sem a pessoa ver a resposta. */
const STOP_AT = 980;
export const NO_MORE_TEXT =
  'Acabaram as mensagens grátis deste mês. Use o sistema; o bot volta dia 1º.';

const WARNING =
  'Aviso: o bot passou de 800 das 1.000 mensagens grátis deste mês. Em 1.000 ele para até o mês virar.';

/**
 * Aviso para juntar à resposta que faz o mês passar de 800; nulo antes e depois dela.
 *
 * @example allowanceWarning(799, 3) // 'Aviso: o bot passou de 800 …'
 */
export function allowanceWarning(
  sentThisMonth: number,
  sending: number,
): string | null {
  const crosses =
    sentThisMonth <= WARN_AFTER && sentThisMonth + sending > WARN_AFTER;
  return crosses ? WARNING : null;
}

export type Allowance = 'free' | 'sparing' | 'over';

/**
 * Como o bot se comporta com o que já foi enviado no mês.
 *
 * @example allowanceOf(980) // 'over': nada mais é processado
 */
export function allowanceOf(sentThisMonth: number): Allowance {
  if (sentThisMonth >= STOP_AT) return 'over';
  return sentThisMonth >= SPARE_AFTER ? 'sparing' : 'free';
}

/**
 * Início do mês da cota: dia 1 às 03:00 UTC, meia-noite de Brasília (sem horário de verão). O fuso da conta na Meta
 * pode ser outro, então a conta é aproximada; por isso o aviso sai com folga.
 *
 * @example freeMonthStart(new Date('2026-12-22T18:00:00Z'), 'America/Sao_Paulo') // 2026-12-01T03:00:00.000Z
 */
export function freeMonthStart(now: Date, timeZone: string): Date {
  const month = toBusinessDate(now, timeZone).slice(0, 7);
  return new Date(`${month}-01T03:00:00Z`);
}
