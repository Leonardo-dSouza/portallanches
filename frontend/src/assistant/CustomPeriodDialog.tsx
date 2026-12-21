import { useState } from 'react';
import type { DateRange } from '../api/types';
import { Dialog } from '../components/Dialog';
import { parseDateKey } from '../history/date-keys';
import { PeriodPicker } from '../history/PeriodPicker';
import { usePeriodChoice } from '../history/use-period-choice';

interface CustomPeriodDialogProps {
  /** Hoje (`AAAA-MM-DD`): o seletor abre no mês de hoje. */
  today: string;
  onConfirm(range: DateRange): void;
  onClose(): void;
}

/**
 * "Outro período…" de um cartão: o mesmo seletor da Análise; confirmar refaz a consulta com as datas escolhidas.
 * Só abre no clique do dono (nunca sozinho).
 *
 * @example <CustomPeriodDialog today="2026-12-16" onConfirm={(range) => refine(range)} onClose={close} />
 */
export function CustomPeriodDialog({
  today,
  onConfirm,
  onClose,
}: CustomPeriodDialogProps) {
  const [now] = useState(() => parseDateKey(today) ?? new Date());
  const period = usePeriodChoice(now, null, 'month');
  const { range } = period;
  return (
    <Dialog title="Outro período" onClose={onClose}>
      <PeriodPicker
        choice={period.choice}
        custom={period.custom}
        month={period.month}
        currentMonth={period.currentMonth}
        today={today}
        problem={period.problem}
        onChoice={period.setChoice}
        onCustom={period.setCustom}
        onMonth={period.setMonth}
      />
      <footer className="dialog-actions">
        <button
          type="button"
          className="button button-secondary"
          onClick={onClose}
        >
          Cancelar
        </button>
        <button
          type="button"
          className="button"
          disabled={!range}
          onClick={() => range && onConfirm(range)}
        >
          Ver este período
        </button>
      </footer>
    </Dialog>
  );
}
