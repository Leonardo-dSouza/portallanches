import { useEffect, useState } from 'react';
import type { SavedOrder } from '../../api/types';
import type { OrderFormProps } from '../OrderForm';
import { useOrderFormSetup } from '../use-order-form-setup';
import { NewOrderView } from './NewOrderView';

interface OrderSlotProps extends OrderFormProps {
  visible: boolean;
  /** O pedido em edição mudou depois de aberto. */
  outdated?: boolean;
}

/**
 * Uma comanda que continua viva fora da vista: ir ao Quadro ou editar outro pedido não apaga o que
 * foi digitado. Escondida, não desenha nada (dois campos com o mesmo id confundiriam a página).
 *
 * @example <OrderSlot visible={tab === 'new'} cash={cash} day={day} editing={null} … />
 */
export function OrderSlot({ visible, ...props }: OrderSlotProps) {
  const [savedNumber, setSavedNumber] = useState<number | null>(null);
  const onSaved = (saved: SavedOrder) => {
    setSavedNumber(saved.dayNumber);
    props.onSaved(saved);
  };
  const setup = useOrderFormSetup({ ...props, onSaved });
  const { quantity } = setup.refs;
  if (savedNumber !== null && setup.form.items.lines.length > 0)
    setSavedNumber(null);
  useEffect(() => {
    if (visible) quantity.current?.focus();
  }, [visible, quantity]);
  if (!visible) return null;
  return <NewOrderView {...props} setup={setup} savedNumber={savedNumber} />;
}
