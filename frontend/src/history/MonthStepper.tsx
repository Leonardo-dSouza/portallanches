import { ChevronLeft, ChevronRight } from 'lucide-react';
import { monthLabel, shiftMonthKey } from './month-range';

interface MonthStepperProps {
  /** Mês mostrado (AAAA-MM). */
  month: string;
  /** Mês de hoje: › para nele (não há mês futuro com venda). */
  current: string;
  onChange(month: string): void;
}

/**
 * "‹ Nov 2026 ›": cada ‹ volta um mês (sem limite), › avança até o mês atual. Mesma largura do botão de hoje.
 *
 * @example <MonthStepper month="2026-11" current="2026-12" onChange={setMonth} />
 */
export function MonthStepper({ month, current, onChange }: MonthStepperProps) {
  return (
    <div className="month-stepper" role="group" aria-label="Escolher o mês">
      <button
        type="button"
        aria-label="Mês anterior"
        onClick={() => onChange(shiftMonthKey(month, -1))}
      >
        <ChevronLeft aria-hidden />
      </button>
      <span className="month-stepper-label">{monthLabel(month)}</span>
      <button
        type="button"
        aria-label="Próximo mês"
        disabled={month >= current}
        onClick={() => onChange(shiftMonthKey(month, 1))}
      >
        <ChevronRight aria-hidden />
      </button>
    </div>
  );
}
