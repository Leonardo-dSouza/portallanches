export const WHATSAPP_MESSAGES = Symbol('WHATSAPP_MESSAGES');

export type NewWhatsappMessage = {
  metaId: string;
  userId: number;
  /** Como a Meta entregou: é para esse número que a resposta vai. */
  phone: string;
  sentAt: Date;
  receivedAt: Date;
};

/** Mensagem que ficou sem fecho quando o servidor parou. */
export type PendingMessage = {
  id: number;
  userId: number;
  phone: string;
  sentCount: number;
  sentAt: Date;
};

/** Registro das mensagens recebidas: evita responder duas vezes e conta as enviadas. Nunca guarda o texto. */
export interface WhatsappMessageRepository {
  /** O id da linha; nulo se a Meta já tinha entregado essa mensagem. */
  record(message: NewWhatsappMessage): Promise<number | null>;
  /** Soma 1 a cada mensagem que a Meta aceitou. */
  addSent(id: number): Promise<void>;
  /** Liga a resposta cujo menu vai aparecer no celular; nulo desfaz. */
  attachAnswer(id: number, answerMessageId: number | null): Promise<void>;
  finish(
    id: number,
    result: { status: 'ANSWERED' | 'FAILED'; at: Date },
  ): Promise<void>;
  /** Resposta do último menu mostrado nesse celular. */
  lastAnswerId(userId: number, phone: string): Promise<number | null>;
  sentSince(since: Date): Promise<number>;
  /** Fecha como FAILED o que ficou RECEIVED e devolve quais eram. Só na subida. */
  failPending(at: Date): Promise<PendingMessage[]>;
  deleteBefore(before: Date): Promise<number>;
}
