import type { DateRange } from '../api/types';
import { DateRangeField } from '../calendar/DateRangeField';
import { MonthStepper } from './MonthStepper';

export type PickerChoice = 'week' | 'month' | 'year' | 'custom';

const CHOICES: { id: PickerChoice; label: string }[] = [
  { id: 'week', label: 'Esta semana' },
  { id: 'month', label: 'Mês' },
  { id: 'year', label: 'Este ano' },
  { id: 'custom', label: 'Personalizado' },
];

interface PeriodPickerProps {
  choice: PickerChoice;
  custom: DateRange;
  /** Mês do "Mês" (AAAA-MM) e o mês de hoje, onde o › para. */
  month: string;
  currentMonth: string;
  /** Hoje (`AAAA-MM-DD`), marcado no calendário do personalizado. */
  today: string;
  problem: string | null;
  onChoice(choice: PickerChoice): void;
  onCustom(range: DateRange): void;
  onMonth(month: string): void;
}

type MonthChoiceProps = Pick<
  PeriodPickerProps,
  'month' | 'currentMonth' | 'onMonth'
>;

/** "Mês" escolhido: o rádio fica para o leitor de tela e as setas tomam o lugar do botão. */
function MonthChoice({ month, currentMonth, onMonth }: MonthChoiceProps) {
  return (
    <div className="month-choice">
      <label className="sr-only">
        <input type="radio" name="period" checked readOnly />
        Mês
      </label>
      <MonthStepper month={month} current={currentMonth} onChange={onMonth} />
    </div>
  );
}

/**
 * Atalhos de período (semana, mês com setas, ano) ou datas livres, com o erro do intervalo inválido.
 *
 * @example <PeriodPicker choice={p.choice} custom={p.custom} month={p.month} currentMonth={p.currentMonth} today="2026-12-21" problem={p.problem} onChoice={p.setChoice} onCustom={p.setCustom} onMonth={p.setMonth} />
 */
export function PeriodPicker(props: PeriodPickerProps) {
  const { choice, custom, today, problem, onChoice, onCustom } = props;
  return (
    <div className="period-picker">
      <fieldset className="choice choice-row" aria-label="Período">
        {CHOICES.map(({ id, label }) =>
          id === 'month' && choice === 'month' ? (
            <MonthChoice key={id} {...props} />
          ) : (
            <label key={id}>
              <input
                type="radio"
                name="period"
                checked={choice === id}
                onChange={() => onChoice(id)}
              />
              {label}
            </label>
          ),
        )}
      </fieldset>
      {choice === 'custom' && (
        <div className="period-dates">
          <DateRangeField
            label="Período"
            value={custom}
            today={today}
            onChange={onCustom}
          />
        </div>
      )}
      {problem && (
        <p className="form-error" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}
