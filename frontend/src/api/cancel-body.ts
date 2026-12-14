/**
 * Corpo de um cancelar com motivo: a senha do admin só vai quando o caixa digitou (fora da trava,
 * a API responde 403 `MANAGER_REQUIRED` e a janela do código repete o pedido com ela).
 *
 * @example api.request('POST', `/orders/${id}/cancel`, cancelBody('Cliente desistiu', senha));
 */
export function cancelBody(
  reason: string,
  managerPassword?: string,
): { reason: string; managerPassword?: string } {
  return {
    reason,
    ...(managerPassword === undefined ? {} : { managerPassword }),
  };
}
