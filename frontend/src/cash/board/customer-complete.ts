import type { OrderFormState } from '../use-order-form';

/**
 * Se o cliente da entrega cabe no resumo: nada obrigatório em branco (o número da casa e a taxa
 * também são) e nenhum homônimo esperando escolha.
 *
 * @example customerComplete(form) // true
 */
export function customerComplete(
  form: Pick<OrderFormState, 'values' | 'customerChoices'>,
): boolean {
  const { customerName, street, houseNumber, neighborhood, fee } = form.values;
  const required = [customerName, street, houseNumber, neighborhood, fee];
  return (
    form.customerChoices.length <= 1 &&
    required.every((text) => text.trim() !== '')
  );
}
