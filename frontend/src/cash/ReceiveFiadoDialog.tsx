import { HandCoins } from 'lucide-react';
import { useRef, type FormEvent, type RefObject } from 'react';
import type { CashApi } from '../api/cash-api';
import type { FiadoReceipt } from '../api/fiado-types';
import type { PaymentMethod } from '../api/types';
import { Dialog } from '../components/Dialog';
import { TextField } from '../components/TextField';
import { focusChoice } from './choice-keys';
import { fiadoSummary, type FiadoTarget } from './fiado-labels';
import { PaymentKeys } from './PaymentKeys';
import { receiveMethods } from './receive-fiado-values';
import { onEnterKey } from './submit-on-enter';
import { SubmitBackActions } from './SubmitBackActions';
import { useReceiveFiado } from './use-receive-fiado';
import { FormError } from '../components/FormError';

interface ReceiveFiadoDialogProps {
  cash: CashApi;
  target: FiadoTarget;
  methods: PaymentMethod[];
  onReceived(receipt: FiadoReceipt): void;
  onClose(): void;
}

interface ReceiveAmountsProps {
  state: ReturnType<typeof useReceiveFiado>;
  extraRef: RefObject<HTMLInputElement | null>;
  keysRef: RefObject<HTMLFieldSetElement | null>;
}

/** Valor e Adicional: o Enter vai ao próximo passo (Adicional, depois as teclas), sem salvar. */
function ReceiveAmounts({ state, extraRef, keysRef }: ReceiveAmountsProps) {
  return (
    <div className="field-pair receive-amounts">
      <TextField
        label="Valor"
        inputMode="decimal"
        data-autofocus
        value={state.values.amount}
        onFocus={(event) => event.target.select()}
        onChange={(value) => state.setField('amount', value)}
        onKeyDown={(event) =>
          onEnterKey(event, () => extraRef.current?.focus())
        }
      />
      <TextField
        label="Adicional (juros)"
        inputMode="decimal"
        ref={extraRef}
        placeholder="Opcional"
        value={state.values.extra}
        onChange={(value) => state.setField('extra', value)}
        onKeyDown={(event) =>
          onEnterKey(event, () => focusChoice(keysRef.current))
        }
      />
    </div>
  );
}

/**
 * Receber o fiado (2026-10-25), pelo teclado como a comanda: Valor (já com o que falta) →
 * Enter → Adicional → Enter → tecla da forma → Enter salva. Entra na gaveta desta noite e não
 * mexe no estoque.
 */
export function ReceiveFiadoDialog(props: ReceiveFiadoDialogProps) {
  const { target, methods } = props;
  const state = useReceiveFiado(props.cash, target, methods, props.onReceived);
  const extraRef = useRef<HTMLInputElement>(null);
  const keysRef = useRef<HTMLFieldSetElement>(null);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void state.submit();
  };
  return (
    <Dialog
      title={`Receber pagamento: ${target.customerName}`}
      onClose={props.onClose}
    >
      <form className="fiado-dialog" onSubmit={submit}>
        <p className="hint">{fiadoSummary(target)}</p>
        <ReceiveAmounts state={state} extraRef={extraRef} keysRef={keysRef} />
        <PaymentKeys
          methods={receiveMethods(methods)}
          value={state.values.paymentMethodId}
          mode={state.values.paymentMode}
          onChange={(value) => state.setField('paymentMethodId', value)}
          onModeChange={(mode) => state.setField('paymentMode', mode)}
          onSubmit={() => void state.submit()}
          groupRef={keysRef}
        />
        <FormError message={state.error} />
        <SubmitBackActions
          Icon={HandCoins}
          label="Receber pagamento"
          busy={state.busy}
          onBack={props.onClose}
        />
      </form>
    </Dialog>
  );
}
