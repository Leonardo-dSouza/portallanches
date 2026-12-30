import type { Order } from '../api/types';
import { ChangeForField } from './ChangeForField';
import { FiadoFields } from './FiadoFields';
import { OrderSplitPanel } from './OrderSplitPayment';
import { PaymentKeys } from './PaymentKeys';
import { PrepaidKey } from './PrepaidKey';
import { SPLIT } from './payment-choice';
import type { CashDay } from './use-cash-day';
import type { OrderFormState } from './use-order-form';
import type { OrderFormRefs } from './use-order-form-setup';

interface OrderFormPaymentProps {
  form: OrderFormState;
  day: CashDay;
  editing: Order | null;
  refs: OrderFormRefs;
  /** Esc na divisão volta para as teclas de pagamento. */
  onCancelSplit(): void;
  /** A tecla "Já pago" ao lado das formas (só no PC). */
  withPrepaid?: boolean;
}

/** Teclas de pagamento da comanda; cada forma leva o foco ao campo que ela pede. */
function OrderPaymentKeys(props: OrderFormPaymentProps) {
  const { form, day, refs } = props;
  return (
    <PaymentKeys
      methods={day.paymentMethods}
      value={form.values.paymentMethodId}
      mode={form.values.paymentMode}
      onChange={(value) => form.setField('paymentMethodId', value)}
      onModeChange={(mode) => form.setField('paymentMode', mode)}
      onSubmit={() => void form.submit()}
      groupRef={refs.payment}
      onSplitChosen={form.split.open}
      onOpenChosen={
        form.values.type === 'COUNTER'
          ? () => refs.name.current?.focus()
          : undefined
      }
      onCashChosen={() => refs.change.current?.focus()}
      onFiadoChosen={() => {
        form.chooseFiado();
        refs.fiadoName.current?.focus();
      }}
      trailing={
        props.withPrepaid ? (
          <PrepaidKey form={form} methods={day.paymentMethods} />
        ) : undefined
      }
    />
  );
}

/**
 * O pagamento da comanda (PC e celular): as teclas e o que a forma escolhida abre (divisão, ou fiado e
 * troco).
 */
export function OrderFormPayment(props: OrderFormPaymentProps) {
  const { form, day, editing, refs } = props;
  if (form.free)
    return <p className="hint">Brinde: nada a receber neste pedido.</p>;
  return (
    <>
      <OrderPaymentKeys {...props} />
      {form.values.paymentMethodId === SPLIT ? (
        <OrderSplitPanel
          form={form}
          methods={day.paymentMethods}
          onCancel={props.onCancelSplit}
        />
      ) : (
        <>
          <FiadoFields
            form={form}
            zones={day.zones}
            businessDate={day.closing.businessDate}
            debtors={day.fiadoDebtors}
            editing={editing}
            customerNameRef={refs.fiadoName}
          />
          <ChangeForField
            form={form}
            methods={day.paymentMethods}
            changeRef={refs.change}
          />
        </>
      )}
    </>
  );
}
