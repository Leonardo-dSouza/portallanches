import type { ProductCost } from '../../api/types';
import { Dialog } from '../../components/Dialog';
import type { OrderFormState } from '../use-order-form';
import { DiscountChoiceForm } from './DiscountChoiceForm';
import { DiscountTargetList } from './DiscountTargetList';
import { useDiscountDraft } from './use-discount-draft';

function OpenDiscountDialog({
  form,
  costs,
}: {
  form: OrderFormState;
  costs: ProductCost[];
}) {
  const draft = useDiscountDraft(form, costs);
  const { close, setReason } = form.discountWindow;
  return (
    <Dialog title="Desconto" className="discount-dialog" onClose={close}>
      <div className="discount-columns">
        <DiscountTargetList draft={draft} />
        <DiscountChoiceForm
          draft={draft}
          reason={form.values.discount?.reason ?? ''}
          onReasonChange={setReason}
        />
      </div>
      <div className="dialog-actions">
        <button type="button" className="button" onClick={close}>
          Concluir
        </button>
      </div>
    </Dialog>
  );
}

/**
 * A janela de desconto (card 23, 2026-12-30): cada item pode ter o seu, e o do pedido todo soma por
 * último. Fica fora do `<form>` da comanda; fechada, não mostra nada.
 *
 * @example <DiscountDialog form={form} />
 */
export function DiscountDialog({ form }: { form: OrderFormState }) {
  const { costs } = form.discountWindow;
  if (costs === null) return null;
  return <OpenDiscountDialog form={form} costs={costs} />;
}
