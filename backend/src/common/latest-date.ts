/** Anos para trás à procura do dia: 29/02 pode estar a até 8 (1896 a 1904). */
const YEARS_BACK = 8;

/** 31/02 viraria 03/03 no `Date`: só vale a data que volta igual. */
function isRealDate(date: string): boolean {
  const moment = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(moment.getTime())) return false;
  return moment.toISOString().startsWith(date);
}

/**
 * O dia e mês mais recentes que não são futuros; nulo se não existe no calendário.
 *
 * @example latestDate({ day: 30, month: 12 }, '2027-01-02') // '2026-12-30'
 */
export function latestDate(
  { day, month }: { day: number; month: number },
  today: string,
): string | null {
  const dayMonth = [month, day].map((n) => String(n).padStart(2, '0'));
  const thisYear = Number(today.slice(0, 4));
  for (let year = thisYear; year >= thisYear - YEARS_BACK; year -= 1) {
    const date = [year, ...dayMonth].join('-');
    if (isRealDate(date) && date <= today) return date;
  }
  return null;
}
