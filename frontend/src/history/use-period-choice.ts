import { useState } from 'react';
import type { DateRange } from '../api/types';
import type { PickerChoice } from './PeriodPicker';
import { monthKeyOf, monthRange } from './month-range';
import { presetRange, rangeError } from './period-range';

export interface PeriodChoice {
  choice: PickerChoice;
  custom: DateRange;
  /** Mês do "Mês" com setas (AAAA-MM) e o mês de hoje. */
  month: string;
  currentMonth: string;
  /** Mensagem do intervalo personalizado inválido; null quando a API aceita. */
  problem: string | null;
  /** Período a buscar; null quando o personalizado é inválido. */
  range: DateRange | null;
  setChoice(choice: PickerChoice): void;
  setCustom(range: DateRange): void;
  setMonth(month: string): void;
}

function rangeOf(
  choice: PickerChoice,
  custom: DateRange,
  month: string,
  now: Date,
): DateRange {
  if (choice === 'custom') return custom;
  if (choice === 'month') return monthRange(month);
  return presetRange(choice, now);
}

/** "Mês" com setas: clicar em "Mês" abre sempre o mês atual (as setas voltam a partir dele). */
function useMonthChoice(
  now: Date,
  initial: PickerChoice,
): Pick<
  PeriodChoice,
  'choice' | 'month' | 'currentMonth' | 'setChoice' | 'setMonth'
> {
  const currentMonth = monthKeyOf(now);
  const [choice, setPicked] = useState<PickerChoice>(initial);
  const [month, setMonth] = useState(currentMonth);
  const setChoice = (next: PickerChoice) => {
    if (next === 'month') setMonth(currentMonth);
    setPicked(next);
  };
  return { choice, month, currentMonth, setChoice, setMonth };
}

/**
 * Estado do `PeriodPicker`: atalho (semana, mês com setas, ano) ou datas livres. `initial` abre
 * direto num intervalo (ex.: o dia que veio do Histórico); sem ele, abre no atalho `start` (a
 * semana, ou o mês no "Outro período…" do assistente).
 *
 * @example const period = usePeriodChoice(new Date(), null);
 */
export function usePeriodChoice(
  now: Date,
  initial: DateRange | null,
  start: Exclude<PickerChoice, 'custom'> = 'week',
): PeriodChoice {
  const months = useMonthChoice(now, initial ? 'custom' : start);
  const [custom, setCustom] = useState<DateRange>(
    () => initial ?? presetRange('month', now),
  );
  const { choice, month } = months;
  const problem = choice === 'custom' ? rangeError(custom) : null;
  const range = rangeOf(choice, custom, month, now);
  return {
    ...months,
    custom,
    problem,
    range: problem ? null : range,
    setCustom,
  };
}
