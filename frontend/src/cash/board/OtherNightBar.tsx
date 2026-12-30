import type { ClosingStatus } from '../../api/types';
import { formatWeekdayDay } from '../../calendar/calendar-math';
import { BackToTodayKey } from '../BackToTodayKey';

interface OtherNightBarProps {
  night: { businessDate: string; status: ClosingStatus };
  onBack(): void;
}

/**
 * O aviso de que a tela não é a de hoje, com a volta (2026-12-29): na linha das abas o "Voltar para
 * hoje" disputava lugar com a data.
 *
 * @example {date !== null && <OtherNightBar night={day.closing} onBack={backToToday} />}
 */
export function OtherNightBar({ night, onBack }: OtherNightBarProps) {
  return (
    <div className="other-night">
      <p>
        Você está vendo a noite de{' '}
        <strong>{formatWeekdayDay(night.businessDate)}</strong>,{' '}
        {night.status === 'OPEN' ? 'ainda aberta' : 'já fechada'}.
      </p>
      <BackToTodayKey onBack={onBack} />
    </div>
  );
}
