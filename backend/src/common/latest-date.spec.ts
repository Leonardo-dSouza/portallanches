import { latestDate } from './latest-date.js';

describe('latestDate', () => {
  it.each([
    [22, 12, '2026-12-30', '2026-12-22'],
    [30, 12, '2026-12-30', '2026-12-30'],
    [31, 12, '2026-12-30', '2025-12-31'],
    [30, 12, '2027-01-02', '2026-12-30'],
    [29, 2, '2027-01-02', '2024-02-29'],
  ])('dia %i/%i visto em %s é %s', (day, month, today, expected) => {
    expect(latestDate({ day, month }, today)).toBe(expected);
  });

  it.each([
    [31, 2],
    [0, 5],
    [10, 13],
  ])('dia %i/%i não existe', (day, month) => {
    expect(latestDate({ day, month }, '2026-12-30')).toBeNull();
  });
});
