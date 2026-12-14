import { useRef, useState, type RefObject } from 'react';
import type { CashApi } from '../api/cash-api';
import type { FiadoOrderView, FiadoPayment } from '../api/fiado-types';
import type { UserRole } from '../api/types';
import { useAuth } from '../auth/auth-context';
import type { CashDay } from '../cash/use-cash-day';
import {
  useFiadoDialogs,
  type FiadoDialogsState,
} from '../cash/use-fiado-dialogs';
import { useIsPhone } from '../cash/use-phone-layout';
import type { StatementActions } from './FiadoStatementPanel';
import { canCancelPayment } from './payment-cancel';
import {
  useFiadoStatement,
  type FiadoStatementState,
} from './use-fiado-statement';

interface CustomerPick {
  customerId: number | null;
  /** A área do extrato: no celular, escolher o cliente rola até ela. */
  statementRef: RefObject<HTMLDivElement | null>;
  selectCustomer(customerId: number): void;
}

export interface FiadoTabState extends CustomerPick {
  statement: FiadoStatementState;
  dialogs: FiadoDialogsState;
  /** O pedido aberto pelo extrato; null = fechado. */
  viewing: FiadoOrderView | null;
  setViewing(view: FiadoOrderView | null): void;
  /** O recebimento a estornar; null = janela fechada. */
  canceling: FiadoPayment | null;
  setCanceling(payment: FiadoPayment | null): void;
  actions: StatementActions;
  /** Depois de cada passo: relê o dia (listas e relatório) e o extrato. */
  changed(): void;
}

function useCustomerPick(): CustomerPick {
  const isPhone = useIsPhone();
  const statementRef = useRef<HTMLDivElement>(null);
  const [customerId, setCustomerId] = useState<number | null>(null);
  const selectCustomer = (id: number) => {
    setCustomerId(id);
    if (!isPhone) return;
    // No celular (2026-11-05): ao tocar num cliente, rola suavemente até o extrato abaixo da lista.
    requestAnimationFrame(() => {
      statementRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    });
  };
  return { customerId, statementRef, selectCustomer };
}

type TabWindows = Pick<
  FiadoTabState,
  'viewing' | 'setViewing' | 'canceling' | 'setCanceling'
>;

/** O pedido aberto pelo extrato e o recebimento a estornar. */
function useTabWindows(): TabWindows {
  const [viewing, setViewing] = useState<FiadoOrderView | null>(null);
  const [canceling, setCanceling] = useState<FiadoPayment | null>(null);
  return { viewing, setViewing, canceling, setCanceling };
}

interface ActionTargets {
  dialogs: FiadoDialogsState;
  setViewing(view: FiadoOrderView): void;
  setCanceling(payment: FiadoPayment): void;
}

/** Noite fechada trava receber e reagendar; o estorno segue a trava do caixa (o admin sempre). */
function statementActions(
  day: CashDay,
  role: UserRole | undefined,
  targets: ActionTargets,
): StatementActions {
  return {
    locked: day.closing.status === 'CLOSED',
    canCancel: (payment) => canCancelPayment(payment, role, day.closing),
    onReceive: targets.dialogs.receive,
    onReschedule: targets.dialogs.reschedule,
    onView: targets.setViewing,
    onCancelPayment: targets.setCanceling,
  };
}

/**
 * O estado da aba Fiado: o cliente escolhido e o extrato dele, as janelas de receber e
 * reagendar, o pedido aberto e o estorno.
 *
 * @example const { statementRef, ...tab } = useFiadoTab(cash, day, onChanged);
 */
export function useFiadoTab(
  cash: CashApi,
  day: CashDay,
  onChanged: () => void,
): FiadoTabState {
  const pick = useCustomerPick();
  const statement = useFiadoStatement(cash, pick.customerId);
  const dialogs = useFiadoDialogs();
  const windows = useTabWindows();
  const role = useAuth().user?.role;
  const changed = () => {
    onChanged();
    statement.reload();
  };
  const actions = statementActions(day, role, { dialogs, ...windows });
  return { ...pick, ...windows, statement, dialogs, actions, changed };
}
