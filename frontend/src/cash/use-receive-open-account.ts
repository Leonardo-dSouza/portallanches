import { useState } from 'react';
import type { CashApi } from '../api/cash-api';
import { moneyToCents } from '../api/money';
import type { Order, PaymentMethod } from '../api/types';
import { SPLIT } from './payment-choice';
import {
  buildOpenAccountPayment,
  EMPTY_OPEN_ACCOUNT_PAYMENT,
  type ReceiveOpenAccountValues,
} from './receive-open-account-values';
import {
  closeSplitChoice,
  collapseSplitChoice,
  openSplitChoice,
  type SplitPartDraft,
} from './split-payment';
import { useSubmitState } from './use-submit-state';

export interface ReceiveOpenAccountState {
  values: ReceiveOpenAccountValues;
  setField(field: keyof ReceiveOpenAccountValues, value: string): void;
  setSplitParts(parts: SplitPartDraft[]): void;
  openSplit(): void;
  closeSplit(): void;
  /** Tirar uma de duas partes: volta para a forma única da que ficou (2026-11-10). */
  collapseSplit(kept: SplitPartDraft): void;
  error: string | null;
  busy: boolean;
  submit(): Promise<void>;
}

/** Trocar a forma limpa o meio da maquininha e, fora do Dividir, as partes. */
function withOpenAccountField(
  current: ReceiveOpenAccountValues,
  field: keyof ReceiveOpenAccountValues,
  value: string,
): ReceiveOpenAccountValues {
  if (field !== 'paymentMethodId') return { ...current, [field]: value };
  return {
    ...current,
    paymentMethodId: value,
    paymentMode: '',
    splitParts: value === SPLIT ? current.splitParts : [],
  };
}

type OpenAccountEditor = Omit<
  ReceiveOpenAccountState,
  'error' | 'busy' | 'submit'
>;

/** Os campos do Receber: a forma, o troco e as partes do Dividir. */
function useOpenAccountValues(): OpenAccountEditor {
  const [values, setValues] = useState(EMPTY_OPEN_ACCOUNT_PAYMENT);
  return {
    values,
    setField: (field, value) =>
      setValues((current) => withOpenAccountField(current, field, value)),
    setSplitParts: (splitParts) =>
      setValues((current) => ({ ...current, splitParts })),
    openSplit: () => setValues(openSplitChoice),
    closeSplit: () => setValues(closeSplitChoice),
    collapseSplit: (kept) =>
      setValues((current) => collapseSplitChoice(current, kept)),
  };
}

/**
 * O Receber do A pagar (card 8, 2026-11-08): a forma por escolher e o troco vazio. Trocar a forma
 * limpa o meio da maquininha, como na comanda; a trava em `ref` barra o Enter duplo antes de o
 * React redesenhar (o mesmo cuidado do pedido, card 9).
 *
 * @example const state = useReceiveOpenAccount(cash, order, day.paymentMethods, closeAndReload);
 */
export function useReceiveOpenAccount(
  cash: CashApi,
  order: Order,
  methods: PaymentMethod[],
  onReceived: (order: Order) => void,
): ReceiveOpenAccountState {
  const editor = useOpenAccountValues();
  const submitting = useSubmitState();
  const submit = async () => {
    const total = moneyToCents(order.amount);
    const built = buildOpenAccountPayment(editor.values, methods, total);
    if (!built.ok) return submitting.setError(built.error);
    await submitting.run(async () => {
      onReceived(await cash.payOrder(order.id, built.input));
    });
  };
  const { error, busy } = submitting;
  return { ...editor, error, busy, submit };
}
