import type { KeyboardEvent } from 'react';
import { flushSync } from 'react-dom';
import type { DeliveryZone } from '../../api/types';
import { OrderFormFields } from '../OrderFormFields';
import type { OrderFormValues } from '../order-form-values';
import type { OrderFormState } from '../use-order-form';
import type { OrderFormRefs } from '../use-order-form-setup';
import { customerComplete } from './customer-complete';
import { useTypingInside } from './use-typing-inside';

/**
 * O cliente da entrega em duas linhas, com a volta aos campos.
 *
 * @example <CustomerSummary values={form.values} onChange={openFields} />
 */
export function CustomerSummary({
  values,
  onChange,
}: {
  values: OrderFormValues;
  onChange(): void;
}) {
  const { customerName, street, houseNumber, neighborhood } = values;
  return (
    <div className="desk-customer" role="group" aria-label="Cliente">
      <p>
        <strong>{customerName}</strong>
        <span>{[street, houseNumber, neighborhood].join(', ')}</span>
        {values.reference && <span>{values.reference}</span>}
        {values.deliveryCode && <span>Com código de entrega</span>}
      </p>
      <button type="button" className="board-link" onClick={onChange}>
        Trocar
      </button>
    </div>
  );
}

interface CustomerBlockProps {
  form: OrderFormState;
  zones: DeliveryZone[];
  refs: OrderFormRefs;
}

/** Enter no último campo vai ao Qtd, como no layout antigo; aqui ele vem antes no documento. */
function leaveToQuantity(refs: OrderFormRefs) {
  return (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || event.key !== 'Enter') return;
    if (event.ctrlKey || event.shiftKey) return;
    const fields = event.currentTarget.querySelectorAll(
      'input:not([type=radio])',
    );
    if ([...fields].at(-1) !== event.target) return;
    event.preventDefault();
    refs.quantity.current?.focus();
  };
}

/**
 * Tipo e cliente no alto da comanda. A entrega preenchida vira resumo quando o foco sai dos campos.
 *
 * @example <CustomerBlock form={form} zones={day.zones} refs={refs} />
 */
export function CustomerBlock({ form, zones, refs }: CustomerBlockProps) {
  const { blockRef, typing, setTyping } = useTypingInside();
  const openFields = () => {
    // O campo só existe depois de renderizar: abre antes de focar.
    flushSync(() => setTyping(true));
    refs.customerName.current?.focus();
  };
  const collapsed = !typing && customerComplete(form);
  return (
    <div
      ref={blockRef}
      className="desk-customer-block"
      onKeyDown={leaveToQuantity(refs)}
    >
      <OrderFormFields
        form={form}
        zones={zones}
        customerNameRef={refs.customerName}
        nameRef={refs.name}
        deliverySummary={
          collapsed ? (
            <CustomerSummary values={form.values} onChange={openFields} />
          ) : undefined
        }
      />
    </div>
  );
}
