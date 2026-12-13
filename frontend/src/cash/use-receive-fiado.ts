import { useState } from 'react';
import type { CashApi } from '../api/cash-api';
import type { FiadoReceipt } from '../api/fiado-types';
import type { PaymentMethod } from '../api/types';
import type { FiadoTarget } from './fiado-labels';
import { typedMoney } from './order-form-values';
import {
  buildFiadoPayment,
  type ReceiveFiadoValues,
} from './receive-fiado-values';
import { useSubmitState } from './use-submit-state';

export interface ReceiveFiadoState {
  values: ReceiveFiadoValues;
  setField(field: keyof ReceiveFiadoValues, value: string): void;
  error: string | null;
  busy: boolean;
  submit(): Promise<void>;
}

const initialFiadoValues = (target: FiadoTarget): ReceiveFiadoValues => ({
  amount: typedMoney(target.remaining),
  extra: '',
  paymentMethodId: '',
  paymentMode: '',
});

function withFiadoField(
  current: ReceiveFiadoValues,
  field: keyof ReceiveFiadoValues,
  value: string,
): ReceiveFiadoValues {
  if (field !== 'paymentMethodId') return { ...current, [field]: value };
  return { ...current, paymentMethodId: value, paymentMode: '' };
}

/**
 * O Receber (2026-10-25): o Valor começa com o que falta, o Adicional vazio e a forma por
 * escolher. Trocar a forma limpa o meio da maquininha, como na comanda.
 *
 * @example const state = useReceiveFiado(cash, target, day.paymentMethods, closeAndReload);
 */
export function useReceiveFiado(
  cash: CashApi,
  target: FiadoTarget,
  methods: PaymentMethod[],
  onReceived: (receipt: FiadoReceipt) => void,
): ReceiveFiadoState {
  const [values, setValues] = useState(() => initialFiadoValues(target));
  const submitting = useSubmitState();
  const setField = (field: keyof ReceiveFiadoValues, value: string) =>
    setValues((current) => withFiadoField(current, field, value));
  const submit = async () => {
    const built = buildFiadoPayment(values, methods);
    if (!built.ok) return submitting.setError(built.error);
    await submitting.run(async () => {
      onReceived(await cash.receiveFiado(target.orderId, built.input));
    });
  };
  const { error, busy } = submitting;
  return { values, setField, error, busy, submit };
}
