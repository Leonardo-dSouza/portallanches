// Contrato público das notas em conversa (2026-12-23): o módulo do WhatsApp entrega a foto, o texto ou o
// toque no botão e envia o que voltar. Nenhuma IA participa.
import type { SessionUser } from '../auth/session-user.js';
import type { ChatChoice, ChatList } from '../common/chat-choice.js';

export const INVOICE_CHAT = Symbol('INVOICE_CHAT');

export interface InvoiceReply {
  /** A lista de itens, em mensagem própria antes do texto; ausente quando a pessoa já a viu. */
  note?: string;
  text: string;
  /** Vazio: a resposta é só texto. */
  buttons: ChatChoice[];
  /** Escolha com mais de 3 opções; aí não há botões. */
  list?: ChatList | null;
}

export interface InvoiceChat {
  /** `onWaiting` roda se a SEFAZ falhar na primeira tentativa, para avisar da demora. */
  photo(
    user: SessionUser,
    jpeg: Uint8Array,
    onWaiting: () => Promise<void>,
  ): Promise<InvoiceReply>;
  /** Nulo: não é da nota, é pergunta ao assistente. */
  text(
    user: SessionUser,
    text: string,
    onWaiting: () => Promise<void>,
  ): Promise<InvoiceReply | null>;
  button(user: SessionUser, id: string): Promise<InvoiceReply>;
  /** Notas abertas: com um gasto em conversa também, "confirmar" escrito não diz qual dos dois é. */
  openCount(user: SessionUser): Promise<number>;
  /** Até quando um texto escrito responde à pergunta da ligação; nulo se não há pergunta. */
  askingUntil(user: SessionUser): Promise<string | null>;
}
