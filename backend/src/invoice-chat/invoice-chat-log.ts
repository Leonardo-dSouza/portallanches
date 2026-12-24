export const INVOICE_CHAT_LOG = Symbol('INVOICE_CHAT_LOG');

/** De onde veio a mensagem, ou o que falhou depois de já ter gravado ou cancelado. */
export type InvoiceChatStep = 'photo' | 'text' | 'button' | 'discard' | 'next';

/** Uma linha por evento. Nunca o texto, a foto, a chave da nota nem dado do consumidor. */
export type InvoiceChatLogEntry =
  | {
      event: 'invoice_chat_answered';
      step: InvoiceChatStep;
      userId: number;
      ms: number;
    }
  | {
      event: 'invoice_chat_failed';
      step: InvoiceChatStep;
      userId: number;
      error: string;
    }
  | { event: 'invoice_chat_startup_failed'; error: string };

export type InvoiceChatLog = (entry: InvoiceChatLogEntry) => void;

/**
 * JSON numa linha do log do contêiner.
 *
 * @example jsonInvoiceChatLog({ event: 'invoice_chat_startup_failed', error: 'TypeError' })
 */
export const jsonInvoiceChatLog: InvoiceChatLog = (entry) =>
  console.info(JSON.stringify({ ...entry, at: new Date().toISOString() }));
