import type { RecentRun } from '../contracts/assistant-run.js';
import {
  DAILY_QUESTION_LIMIT,
  isBusy,
  quotaRejection,
} from './assistant-quota.js';

const ZONE = 'America/Sao_Paulo';
// 23h de sexta, 11/12, em Brasília.
const NOW = new Date('2026-12-12T02:00:00.000Z');
const minutesAgo = (minutes: number) =>
  new Date(NOW.getTime() - minutes * 60 * 1000);
const finished = (startedAt: Date): RecentRun => ({
  status: 'COMPLETED',
  startedAt,
  provider: 'anthropic',
});
const today = (count: number): RecentRun[] =>
  Array.from({ length: count }, () => finished(minutesAgo(30)));

describe('quotaRejection', () => {
  it('sem execuções: libera', () => {
    expect(quotaRejection([], NOW, ZONE)).toBeNull();
  });

  it('resposta em andamento há menos de 2 min: ASSISTANT_BUSY', () => {
    const running: RecentRun = {
      status: 'RUNNING',
      startedAt: minutesAgo(1),
      provider: 'anthropic',
    };

    expect(quotaRejection([running], NOW, ZONE)).toBe('ASSISTANT_BUSY');
  });

  it('refino (provider none) não conta para o limite do dia', () => {
    const refines = Array.from(
      { length: DAILY_QUESTION_LIMIT },
      (): RecentRun => ({ ...finished(minutesAgo(30)), provider: 'none' }),
    );

    expect(quotaRejection(refines, NOW, ZONE)).toBeNull();
  });

  it('refino em andamento ainda trava a próxima pergunta', () => {
    const refining: RecentRun = {
      status: 'RUNNING',
      startedAt: minutesAgo(0),
      provider: 'none',
    };

    expect(quotaRejection([refining], NOW, ZONE)).toBe('ASSISTANT_BUSY');
  });

  it('RUNNING há mais de 2 min conta como morta e não trava', () => {
    const dead: RecentRun = {
      status: 'RUNNING',
      startedAt: minutesAgo(3),
      provider: 'anthropic',
    };

    expect(quotaRejection([dead], NOW, ZONE)).toBeNull();
  });

  it('60 perguntas no dia de Brasília: ASSISTANT_DAILY_LIMIT; 59 ainda libera', () => {
    expect(DAILY_QUESTION_LIMIT).toBe(60);
    expect(quotaRejection(today(59), NOW, ZONE)).toBeNull();
    expect(quotaRejection(today(60), NOW, ZONE)).toBe('ASSISTANT_DAILY_LIMIT');
  });

  it('o dia vira à meia-noite de Brasília, não em UTC', () => {
    // 23h59 de quinta em Brasília (02h59 de sexta em UTC): ontem, não conta.
    const yesterday = finished(new Date('2026-12-11T02:59:00.000Z'));
    // 20h30 de sexta em Brasília (dia 11 em UTC; agora já é dia 12 em UTC): hoje, conta.
    const earlyTonight = finished(new Date('2026-12-11T23:30:00.000Z'));

    expect(quotaRejection([...today(59), yesterday], NOW, ZONE)).toBeNull();
    expect(quotaRejection([...today(59), earlyTonight], NOW, ZONE)).toBe(
      'ASSISTANT_DAILY_LIMIT',
    );
  });
});

describe('isBusy', () => {
  const running = (minutes: number): RecentRun => ({
    status: 'RUNNING',
    startedAt: minutesAgo(minutes),
    provider: 'none',
  });

  it('execução viva trava; morta (mais de 2 min) ou fechada não', () => {
    expect(isBusy([running(1)], NOW)).toBe(true);
    expect(isBusy([running(3)], NOW)).toBe(false);
    expect(isBusy(today(DAILY_QUESTION_LIMIT), NOW)).toBe(false);
  });
});
