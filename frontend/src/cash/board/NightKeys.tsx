import { RefreshCw } from 'lucide-react';
import { useAuth } from '../../auth/auth-context';
import { DatePopoverField } from '../../calendar/DatePopoverField';
import { formatShortDay } from '../../calendar/calendar-math';
import { SingleDayPicker } from '../../calendar/SingleDayPicker';
import type { ClosingStatus } from '../../api/types';
import { BackToTodayKey } from '../BackToTodayKey';

const STATUS_LABEL = { OPEN: 'Aberto', CLOSED: 'Fechado' } as const;

interface NightKeysProps {
  night: { businessDate: string; status: ClosingStatus };
  /** Hoje (`YYYY-MM-DD`): marca o dia no calendário. */
  today: string;
  /** `true` quando a tela está no "hoje" do servidor (sem data escolhida). */
  isToday: boolean;
  onPickDate(date: string | null): void;
  onRefresh(): void;
}

/** "ter, 29/12 · Aberto": o admin escolhe outra noite nela; o caixa só lê (2026-10-15). */
function NightKey({ night, today, onPickDate }: NightKeysProps) {
  const isAdmin = useAuth().user?.role === 'ADMIN';
  const text = `${formatShortDay(night.businessDate)} · ${STATUS_LABEL[night.status]}`;
  if (!isAdmin) return <span className="night-label">{text}</span>;
  return (
    <DatePopoverField label="Data do caixa" valueText={text} hideLabel>
      <SingleDayPicker
        value={night.businessDate}
        today={today}
        isDisabled={() => false}
        onPicked={onPickDate}
      />
    </DatePopoverField>
  );
}

/**
 * A noite e o Atualizar no canto das abas (topo A, 2026-12-29): eram uma linha inteira acima da
 * lista e agora cabem na das abas. Em outra noite a tecla fica amarela.
 *
 * @example <NightKeys night={day.closing} today={today} isToday={date === null} … />
 */
export function NightKeys(props: NightKeysProps) {
  const { night, isToday, onPickDate, onRefresh } = props;
  return (
    <div
      className="night-keys"
      data-status={night.status}
      data-other-night={!isToday || undefined}
    >
      <NightKey {...props} />
      {!isToday && <BackToTodayKey onBack={() => onPickDate(null)} />}
      <button
        type="button"
        className="button button-secondary night-refresh"
        title="Atualizar"
        aria-label="Atualizar"
        onClick={onRefresh}
      >
        <RefreshCw aria-hidden />
      </button>
    </div>
  );
}
