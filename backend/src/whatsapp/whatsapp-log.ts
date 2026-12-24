/**
 * Uma linha por evento no log do contêiner. Nunca o texto, o telefone inteiro, segredo ou o id da Meta (que traz o
 * telefone em base64): o `messageId` é o id da nossa linha.
 */
export type WhatsappLogEntry =
  | {
      event: 'whatsapp_ignored';
      last4: string;
      reason: 'unknown_phone' | 'not_active_admin';
    }
  | { event: 'whatsapp_sender_without_phone'; count: number }
  | {
      /** `whatsapp_account_problem`: conta restrita ou sem pagamento; precisa de alguém no painel da Meta. */
      event: 'whatsapp_delivery_failed' | 'whatsapp_account_problem';
      code: number;
    }
  | { event: 'whatsapp_receive_failed'; error: string }
  /** Token vencido ou revogado: gerar outro no painel da Meta. */
  | { event: 'whatsapp_token_rejected'; messageId: number }
  | {
      /** `whatsapp_media_failed`: a foto não veio da Meta. */
      event: 'whatsapp_answer_failed' | 'whatsapp_media_failed';
      messageId: number;
      error: string;
    }
  | { event: 'whatsapp_startup_failed'; error: string }
  | { event: 'whatsapp_disabled'; problem: string };

export type WhatsappLog = (entry: WhatsappLogEntry) => void;

export const WHATSAPP_LOG = Symbol('WHATSAPP_LOG');

/**
 * JSON numa linha (`docker compose logs backend`), como o `jsonAssistantLog`.
 *
 * @example jsonWhatsappLog({ event: 'whatsapp_delivery_failed', code: 131047 })
 */
export const jsonWhatsappLog: WhatsappLog = (entry) =>
  console.info(JSON.stringify({ ...entry, at: new Date().toISOString() }));

/**
 * Só o nome do erro: a mensagem do Prisma pode repetir os dados gravados (telefone, id da Meta).
 *
 * @example errorName(new TypeError('5511900000001')) // 'TypeError'
 */
export const errorName = (error: unknown): string =>
  error instanceof Error ? error.name : typeof error;
