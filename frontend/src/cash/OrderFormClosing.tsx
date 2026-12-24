import type { Order } from '../api/types';
import { FormError } from '../components/FormError';
import { OrderFormActions } from './OrderFormActions';
import { OrderTotals } from './OrderTotals';
import type { ConfirmTwice } from './use-confirm-twice';
import type { OrderFormState } from './use-order-form';

interface OrderFormClosingProps {
  form: OrderFormState;
  editing: Order | null;
  adding?: Order | null;
  clear: ConfirmTwice;
  onCancelEdit(): void;
  /** O texto do Salvar no pedido novo ("Salvar e imprimir" no layout novo). */
  saveLabel?: string;
}

/** O fim da comanda no PC e no celular: totais, aviso, erro e os botões Salvar/Limpar. */
export function OrderFormClosing({
  form,
  editing,
  adding,
  clear,
  onCancelEdit,
  saveLabel,
}: OrderFormClosingProps) {
  return (
    <>
      <OrderTotals form={form} editing={adding ?? editing} />
      {form.notice && (
        <p className="form-notice" role="status">
          {form.notice}
        </p>
      )}
      <FormError message={form.error} />
      <OrderFormActions
        form={form}
        editing={editing}
        adding={adding}
        onCancelEdit={onCancelEdit}
        clear={clear}
        saveLabel={saveLabel}
      />
    </>
  );
}
