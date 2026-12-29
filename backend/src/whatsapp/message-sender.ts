import { errorName } from './whatsapp-log.js';

export const MESSAGE_SENDER = Symbol('MESSAGE_SENDER');

/** Botão de resposta: até 3 por mensagem, título de até 20 caracteres. */
export type MessageButton = { id: string; title: string };

/** Linha de lista: título de até 24 caracteres, descrição de até 72. */
export type ListRow = { id: string; title: string; description?: string };

/** Lista que abre por um botão: até 10 linhas somando as seções. Com uma seção só, o título é dispensado. */
export type MessageList = {
  button: string;
  sections: { title?: string; rows: ListRow[] }[];
};

/** Envio de mensagens, sem o resto do módulo saber que é a API da Meta. Lança `SendFailure`. */
export interface MessageSender {
  sendText(to: string, body: string): Promise<void>;
  /** O corpo de uma mensagem com botões vai até 1.024 caracteres. */
  sendButtons(
    to: string,
    body: string,
    buttons: MessageButton[],
  ): Promise<void>;
  sendList(to: string, body: string, list: MessageList): Promise<void>;
  /** Mostra "digitando" e marca a mensagem recebida como lida. */
  showTyping(metaId: string): Promise<void>;
}

/**
 * Envio que falhou. `temporary` vale repetir; `token` pede token novo; `final` não adianta ou não é seguro repetir.
 * `undelivered` diz se é certo que a mensagem não saiu. Só leva o código: nunca texto, telefone ou token.
 *
 * @example throw new SendFailure('temporary', 'meta_131056', true)
 */
export class SendFailure extends Error {
  override readonly name = 'SendFailure';

  constructor(
    override readonly cause: 'temporary' | 'token' | 'final',
    readonly code: string,
    readonly undelivered: boolean,
  ) {
    super(`envio pelo WhatsApp falhou: ${cause} (${code})`);
  }
}

/**
 * O que vai ao log de uma falha: o código do envio, ou o nome do erro.
 *
 * @example failureLabel(new SendFailure('final', 'meta_131047', true)) // 'meta_131047'
 */
export const failureLabel = (error: unknown): string =>
  error instanceof SendFailure ? error.code : errorName(error);
