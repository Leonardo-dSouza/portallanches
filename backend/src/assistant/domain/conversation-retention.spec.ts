import {
  CONVERSATION_RETENTION_DAYS,
  idleCutoff,
} from './conversation-retention.js';

describe('idleCutoff', () => {
  it('90 dias antes de agora (decisão do dono de 10/12)', () => {
    const now = new Date('2026-12-11T22:00:00.000Z');

    expect(CONVERSATION_RETENTION_DAYS).toBe(90);
    expect(idleCutoff(now)).toEqual(new Date('2026-09-12T22:00:00.000Z'));
  });
});
