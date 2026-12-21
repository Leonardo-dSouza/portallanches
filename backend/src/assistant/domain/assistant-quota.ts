import { toBusinessDate } from '../../closing/business-date.js';
import type {
  AssistantErrorCode,
  RecentRun,
} from '../contracts/assistant-run.js';

/** Perguntas por usuário por dia de Brasília (escolha aprovada em 11/12). */
export const DAILY_QUESTION_LIMIT = 60;
/** A resposta corta em 60 s; RUNNING mais velho que isso é execução morta e não trava o dono. */
export const STALE_RUN_MS = 2 * 60 * 1000;

type QuotaRejection = Extract<
  AssistantErrorCode,
  'ASSISTANT_BUSY' | 'ASSISTANT_DAILY_LIMIT'
>;

const isAlive = (run: RecentRun, now: Date): boolean =>
  run.status === 'RUNNING' &&
  now.getTime() - run.startedAt.getTime() < STALE_RUN_MS;

/**
 * Por que a pergunta não pode começar agora, ou `null` se pode: uma resposta por vez e no máximo 60 por
 * dia (todas as execuções do modelo no dia contam, inclusive as que falharam; refino não conta).
 *
 * @example quotaRejection(recentRuns, new Date(), 'America/Sao_Paulo') // 'ASSISTANT_BUSY'
 */
export function quotaRejection(
  runs: readonly RecentRun[],
  now: Date,
  timeZone: string,
): QuotaRejection | null {
  if (runs.some((run) => isAlive(run, now))) return 'ASSISTANT_BUSY';
  const today = toBusinessDate(now, timeZone);
  // Refino (provider 'none') não chama o modelo nem gasta: trava a vez, mas não conta para o limite do dia.
  const todays = runs.filter(
    (run) =>
      run.provider !== 'none' &&
      toBusinessDate(run.startedAt, timeZone) === today,
  );
  return todays.length >= DAILY_QUESTION_LIMIT ? 'ASSISTANT_DAILY_LIMIT' : null;
}
