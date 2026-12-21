import { describe, expect, it } from 'vitest';
import type { Closing } from '../api/types';
import { closedNightToKeep } from './closed-night';

class FakeNightCash {
  private readonly answer: Closing | Error;

  constructor(answer: Closing | Error) {
    this.answer = answer;
  }

  async closingToday(): Promise<Closing> {
    if (this.answer instanceof Error) throw this.answer;
    return this.answer;
  }
}

const night = (businessDate: string, status: Closing['status']): Closing => ({
  id: 1,
  businessDate,
  status,
  openingCash: '30.00',
});

const CLOSED = night('2026-12-20', 'CLOSED');

describe('closedNightToKeep (regressão 2026-12-21)', () => {
  it('devolve a noite fechada quando o "hoje" do servidor virou', async () => {
    const cash = new FakeNightCash(night('2026-12-21', 'OPEN'));
    expect(await closedNightToKeep(cash, CLOSED)).toBe('2026-12-20');
  });

  it('devolve null quando a noite continua a mesma (fechou antes da meia-noite)', async () => {
    expect(
      await closedNightToKeep(new FakeNightCash(CLOSED), CLOSED),
    ).toBeNull();
  });

  it('devolve null quando a consulta falha', async () => {
    const cash = new FakeNightCash(new Error('rede'));
    expect(await closedNightToKeep(cash, CLOSED)).toBeNull();
  });
});
