import { useEffect, useState } from 'react';
import type { CashApi } from '../api/cash-api';
import { errorMessage } from '../api/error-message';
import type { Closing, ClosingReport } from '../api/types';
import { Skeleton } from '../components/Skeleton';
import { CloseDayButton } from './CloseDayButton';
import { ClosedNotice } from './ClosedNotice';
import { OpeningCashCorrection } from './CorrectOpeningCashButton';
import { DrawerCountForm } from './DrawerCountForm';
import { formatMoney } from '../api/money';
import type { Order } from '../api/types';
import { openAccountsOf } from './open-accounts';
import { ReportFigures } from './ReportFigures';
import type { CashDay } from './use-cash-day';

interface ReportTabProps {
  cash: CashApi;
  day: CashDay;
  onChanged(): void;
  /** A noite fechou: quem segura a tela decide se fica nela ou segue ao vivo. */
  onClosed(closed: Closing): void;
  /** Com ele, a noite fechada reabre aqui (layout novo, 2026-12-29). */
  onReopened?(): void;
}

/**
 * As contas A pagar que seguram o fechamento (card 8, 2026-11-08): o backend já recusa fechar
 * com elas; aqui o caixa vê quais são antes de tentar.
 */
function OpenAccountsWarning({ open }: { open: Order[] }) {
  if (open.length === 0) return null;
  return (
    <div className="open-accounts-warning" role="alert">
      <p>Receba as contas A pagar antes de fechar o dia:</p>
      <ul>
        {open.map((order) => (
          <li key={order.id}>
            #{order.dayNumber} {order.customerName} ·{' '}
            {formatMoney(order.amount)}
          </li>
        ))}
      </ul>
    </div>
  );
}

interface ClosePanelProps extends Pick<
  ReportTabProps,
  'cash' | 'day' | 'onClosed'
> {
  report: ClosingReport;
}

/** Fechamento: contagem da gaveta (quando Cadastros pede) ou só a tecla de fechar. */
function ClosePanel({ cash, day, report, onClosed }: ClosePanelProps) {
  const blocked = openAccountsOf(day.orders).length > 0;
  return (
    <section className="card close-panel">
      <h2>Fechamento</h2>
      <p className="hint">
        {report.drawer.countRequired
          ? 'Conte a gaveta, o PIX e cada maquininha. Fechar o dia grava a contagem.'
          : 'Confira os totais acima antes de fechar o dia.'}
      </p>
      <OpenAccountsWarning open={openAccountsOf(day.orders)} />
      {report.drawer.countRequired ? (
        <DrawerCountForm
          cash={cash}
          toCount={report.drawer.toCount}
          onClosed={onClosed}
          blocked={blocked}
        />
      ) : (
        <CloseDayButton cash={cash} onClosed={onClosed} blocked={blocked} />
      )}
    </section>
  );
}

/** Os números, que recarregam quando pedidos ou gastos mudam, e o fechamento. */
function ReportBody({ cash, day, onChanged, onClosed }: ReportTabProps) {
  const [report, setReport] = useState<ClosingReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    cash.reportToday().then(
      (loaded) => {
        setReport(loaded);
        setError(null);
      },
      (failure) => setError(errorMessage(failure)),
    );
  }, [cash, day]);
  if (error)
    return (
      <p className="form-error" role="alert">
        {error}
      </p>
    );
  if (!report) return <Skeleton label="Carregando relatório…" rows={4} />;
  return (
    <div className="report-page">
      <ReportFigures
        report={report}
        action={
          <OpeningCashCorrection
            cash={cash}
            openingCash={report.drawer.openingCash}
            onSaved={onChanged}
          />
        }
      />
      {day.closing.status === 'OPEN' && (
        <ClosePanel cash={cash} day={day} report={report} onClosed={onClosed} />
      )}
    </div>
  );
}

/** Confere os totais do dia antes de fechar; fechado, mostra a noite e a deixa reabrir. */
export function ReportTab(props: ReportTabProps) {
  const { closing } = props.day;
  const { onReopened } = props;
  return (
    <>
      <ReportBody {...props} />
      {/* Fora do corpo: se o relatório não carregar, ainda dá para reabrir. */}
      {closing.status === 'CLOSED' && onReopened && (
        <ClosedNotice
          what="pedidos, gastos e consumos"
          {...{ closing, onReopened }}
        />
      )}
    </>
  );
}
