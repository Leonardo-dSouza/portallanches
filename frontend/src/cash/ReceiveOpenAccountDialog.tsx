import { HandCoins } from 'lucide-react';
import { useRef, type FormEvent } from 'react';
import type { CashApi } from '../api/cash-api';
import { formatMoney, moneyToCents } from '../api/money';
import type { Order, PaymentMethod } from '../api/types';
import { Dialog } from '../components/Dialog';
import { TextField } from '../components/TextField';
import { focusChoice } from './choice-keys';
import { PaymentKeys } from './PaymentKeys';
import { SPLIT } from './payment-choice';
import { receiveMethods } from './receive-fiado-values';
import { isCashChoice } from './receive-open-account-values';
import { SplitPaymentPanel } from './SplitPaymentPanel';
import { onEnterKey } from './submit-on-enter';
import { SubmitBackActions } from './SubmitBackActions';
import { useReceiveOpenAccount } from './use-receive-open-account';
import { FormError } from '../components/FormError';

interface ReceiveOpenAccountDialogProps {
  cash: CashApi;
  order: Order;
  methods: PaymentMethod[];
  onReceived(order: Order): void;
  onClose(): void;
}

type OpenAccountState = ReturnType<typeof useReceiveOpenAccount>;

interface OpenAccountPaymentProps {
  order: Order;
  methods: PaymentMethod[];
  state: OpenAccountState;
  send(): void;
}

/** O Dividir do A pagar: Esc ou desfazer a divisão volta o foco às teclas da forma. */
function OpenAccountSplit({
  order,
  methods,
  state,
  send,
  onBackToKeys,
}: OpenAccountPaymentProps & { onBackToKeys(): void }) {
  return (
    <SplitPaymentPanel
      totalCents={moneyToCents(order.amount)}
      methods={receiveMethods(methods)}
      parts={state.values.splitParts}
      allowChange
      changeFor={state.values.changeFor}
      onChange={state.setSplitParts}
      onChangeFor={(changeFor) => state.setField('changeFor', changeFor)}
      onCancel={() => {
        state.closeSplit();
        onBackToKeys();
      }}
      onCollapse={(kept) => {
        state.collapseSplit(kept);
        onBackToKeys();
      }}
      onSubmit={send}
    />
  );
}

/** A forma do A pagar: as teclas e, conforme a escolha, o Dividir ou o "Troco para". */
function OpenAccountPayment(props: OpenAccountPaymentProps) {
  const { methods, state, send } = props;
  const keysRef = useRef<HTMLFieldSetElement>(null);
  const changeRef = useRef<HTMLInputElement>(null);
  const backToKeys = () => focusChoice(keysRef.current);
  return (
    <>
      <PaymentKeys
        methods={receiveMethods(methods)}
        value={state.values.paymentMethodId}
        mode={state.values.paymentMode}
        onChange={(value) => state.setField('paymentMethodId', value)}
        onModeChange={(mode) => state.setField('paymentMode', mode)}
        onSubmit={send}
        onCashChosen={() => changeRef.current?.focus()}
        onSplitChosen={state.openSplit}
        groupRef={keysRef}
        autoFocus
      />
      {state.values.paymentMethodId === SPLIT ? (
        <OpenAccountSplit {...props} onBackToKeys={backToKeys} />
      ) : (
        isCashChoice(state.values, methods) && (
          <TextField
            label="Troco para"
            inputMode="decimal"
            ref={changeRef}
            placeholder="Vazio = sem troco"
            value={state.values.changeFor}
            onChange={(value) => state.setField('changeFor', value)}
            // Enter no "Troco para" salva, como na comanda.
            onKeyDown={(event) => onEnterKey(event, send)}
          />
        )
      )}
    </>
  );
}

/**
 * Receber o A pagar sem abrir o Editar (card 8, 2026-11-08), pelo teclado: tecla da forma (1 a
 * N) → [meio da maquininha] → Enter salva; no dinheiro, o foco vai ao "Troco para". Sem a forma
 * fiado: virar fiado pede o cliente, e isso é pelo Editar. Trocar só a forma não imprime.
 */
export function ReceiveOpenAccountDialog(props: ReceiveOpenAccountDialogProps) {
  const { order, methods } = props;
  const state = useReceiveOpenAccount(
    props.cash,
    order,
    methods,
    props.onReceived,
  );
  const send = () => void state.submit();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    send();
  };
  return (
    <Dialog
      title={`Receber: ${order.customerName ?? `#${order.dayNumber}`}`}
      onClose={props.onClose}
    >
      <form className="fiado-dialog" onSubmit={submit}>
        <p className="hint">
          #{order.dayNumber} · {formatMoney(order.amount)}
        </p>
        <OpenAccountPayment
          order={order}
          methods={methods}
          state={state}
          send={send}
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
