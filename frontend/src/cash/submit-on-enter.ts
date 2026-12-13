import type { KeyboardEvent } from 'react';
import type { OrderFormState } from './use-order-form';

/**
 * Enter (sem Ctrl) num campo faz o próximo passo em vez de enviar o formulário pela metade.
 *
 * @example <TextField label="Valor" onKeyDown={(event) => onEnterKey(event, focusExtra)} … />
 */
export function onEnterKey(
  event: KeyboardEvent<HTMLInputElement>,
  next: () => void,
): void {
  if (event.key !== 'Enter' || event.ctrlKey) return;
  event.preventDefault();
  next();
}

/**
 * O Enter no último campo da comanda salva, como o Enter nas teclas do pagamento (o Troco e o
 * Nome do cliente no fiado do balcão).
 *
 * @example <TextField label="Troco para" onKeyDown={(event) => submitOnEnter(event, form)} … />
 */
export function submitOnEnter(
  event: KeyboardEvent<HTMLInputElement>,
  form: OrderFormState,
): void {
  onEnterKey(event, () => void form.submit());
}
