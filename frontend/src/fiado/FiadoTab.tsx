import type { CashApi } from '../api/cash-api';
import { EmptyState } from '../components/EmptyState';
import { Skeleton } from '../components/Skeleton';
import { FiadoDialogs } from '../cash/FiadoDialogs';
import type { CashDay } from '../cash/use-cash-day';
import { CancelFiadoPaymentDialog } from './CancelFiadoPaymentDialog';
import { DebtorList } from './DebtorList';
import { FiadoOrderDetails } from './FiadoOrderDetails';
import {
  FiadoStatementPanel,
  type StatementActions,
} from './FiadoStatementPanel';
import type { FiadoStatementState } from './use-fiado-statement';
import { useFiadoTab, type FiadoTabState } from './use-fiado-tab';

interface TabProps {
  cash: CashApi;
  day: CashDay;
  onChanged(): void;
}

interface StatementAreaProps {
  day: CashDay;
  customerId: number | null;
  actions: StatementActions;
  statement: FiadoStatementState;
}

function StatementArea({
  day,
  customerId,
  actions,
  statement,
}: StatementAreaProps) {
  if (customerId === null)
    return (
      <EmptyState
        title="Escolha um cliente"
        hint="O extrato mostra quanto falta pagar, o que já foi pago e a data combinada."
      />
    );
  if (statement.error)
    return (
      <p className="form-error" role="alert">
        {statement.error}
      </p>
    );
  if (!statement.statement) return <Skeleton label="Carregando o extrato…" />;
  return (
    <FiadoStatementPanel
      statement={statement.statement}
      methods={day.paymentMethods}
      {...actions}
    />
  );
}

/** O estorno e o pedido aberto pelo extrato: as janelas que a própria aba abre. */
function FiadoTabWindows({
  cash,
  day,
  tab,
}: {
  cash: CashApi;
  day: CashDay;
  tab: Omit<FiadoTabState, 'statementRef'>;
}) {
  return (
    <>
      {tab.canceling && (
        <CancelFiadoPaymentDialog
          cash={cash}
          payment={tab.canceling}
          onCanceled={() => {
            tab.setCanceling(null);
            tab.changed();
          }}
          onClose={() => tab.setCanceling(null)}
        />
      )}
      {tab.viewing && (
        <FiadoOrderDetails
          key={tab.viewing.orderId}
          cash={cash}
          day={day}
          view={tab.viewing}
          customerName={tab.statement.statement?.customer.name ?? ''}
          locked={tab.actions.locked}
          steps={tab.dialogs}
          onChanged={tab.changed}
          onClose={() => tab.setViewing(null)}
        />
      )}
    </>
  );
}

/**
 * Aba Fiado do caixa (2026-10-25): quem deve e quem quitou à esquerda, o extrato do escolhido à direita, com
 * Receber pagamento, Reagendar pagamento, o pedido inteiro ao clicar (2026-10-27) e Estornar. Cada passo relê o extrato e o dia (as listas e o relatório).
 */
export function FiadoTab({ cash, day, onChanged }: TabProps) {
  const { statementRef, ...tab } = useFiadoTab(cash, day, onChanged);
  return (
    <div className="cash-grid fiado-grid">
      <DebtorList
        debtors={day.fiadoDebtors}
        settled={day.fiadoSettled}
        today={day.closing.businessDate}
        selectedId={tab.customerId}
        onSelect={tab.selectCustomer}
      />
      <div ref={statementRef} className="fiado-statement-area">
        <StatementArea
          day={day}
          customerId={tab.customerId}
          actions={tab.actions}
          statement={tab.statement}
        />
      </div>
      <FiadoDialogs
        cash={cash}
        day={day}
        state={tab.dialogs}
        onChanged={tab.changed}
      />
      <FiadoTabWindows cash={cash} day={day} tab={tab} />
    </div>
  );
}
