import { waitLevel } from './wait-level';

const LIMITS = { slowMinutes: 30, lateMinutes: 50 };
const SINCE = '2026-09-22T23:00:00Z';
const after = (minutes: number, seconds = 0) =>
  new Date(Date.parse(SINCE) + minutes * 60_000 + seconds * 1000);

describe('waitLevel', () => {
  it.each([
    [0, 0, 'ok'],
    [29, 59, 'ok'],
    [30, 0, 'slow'],
    [49, 59, 'slow'],
    [50, 0, 'late'],
    [300, 0, 'late'],
  ])('%i min %i s: %s', (minutes, seconds, level) => {
    expect(waitLevel(SINCE, after(minutes, seconds), LIMITS)).toBe(level);
  });

  it('relógio adiantado no servidor: ok', () => {
    expect(waitLevel(SINCE, after(-3), LIMITS)).toBe('ok');
  });
});
