import Anthropic from '@anthropic-ai/sdk';
import { ModelError } from '../../contracts/assistant-model.js';

/** Status e tipo do erro para o log; a mensagem do provedor nunca sai daqui. */
function detailOf(error: InstanceType<typeof Anthropic.APIError>): string {
  return `status=${error.status ?? 'none'} type=${error.type ?? error.name}`;
}

/**
 * Erro tipado do SDK → código estável. Cancelamento e erro que não é da API voltam como estão: o runner
 * decide pelo sinal (prazo ou aba fechada) e registra só o nome.
 *
 * @example toModelError(new Anthropic.RateLimitError(...)) // ModelError('PROVIDER_LIMIT', 'status=429 ...')
 */
export function toModelError(error: unknown): unknown {
  if (error instanceof Anthropic.APIUserAbortError) return error;
  if (!(error instanceof Anthropic.APIError)) return error;
  const detail = detailOf(error);
  const noCredit =
    error instanceof Anthropic.PaymentRequiredError ||
    error.type === 'billing_error';
  if (noCredit) return new ModelError('PROVIDER_NO_CREDIT', detail);
  if (error instanceof Anthropic.RateLimitError) {
    return new ModelError('PROVIDER_LIMIT', detail);
  }
  // Conexão, 5xx, sobrecarga, chave errada e 400 (nosso pedido): para o dono, "não respondeu agora".
  return new ModelError('PROVIDER_UNAVAILABLE', detail);
}
