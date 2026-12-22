import { toBusinessDate } from '../../closing/business-date.js';

/** A Meta dá 1.000 mensagens de serviço por mês; sem forma de pagamento, para de entregar depois delas. */
const WARN_AFTER = 800;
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
