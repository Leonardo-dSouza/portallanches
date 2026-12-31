import type {
  AssistantChat,
  ChatAnswer,
  ChatMenuEntry,
  ChatNotice,
} from '../assistant/assistant.api.js';
import type { ActiveAdminReader } from '../auth/auth.api.js';
import type { SessionUser } from '../auth/session-user.js';
import type {
  NewWhatsappMessage,
  PendingMessage,
  WhatsappMessageRepository,
} from './persistence/whatsapp-message-repository.js';
import type {
  MessageIntake,
  ReceivedMessage,
} from './receive-webhook.service.js';
import type {
  InvoiceChat,
  InvoiceReply,
} from '../invoice-chat/invoice-chat.api.js';
import type { MediaSource } from './media-source.js';
import type {
  MessageButton,
  MessageList,
  MessageSender,
} from './message-sender.js';
import { OWNER_PHONE, PHONE_NUMBER_ID } from './webhook-payloads.fixture.js';
import type { WhatsappLogEntry } from './whatsapp-log.js';
import type { WhatsappSettings } from './whatsapp-settings.js';

/** Configuração completa, com segredos de mentira. */
export const WHATSAPP_TEST_SETTINGS: WhatsappSettings = {
  accessToken: 'segredo-x',
  appSecret: 'segredo-app',
  verifyToken: 'segredo-verificacao',
  phoneNumberId: PHONE_NUMBER_ID,
  usernameByPhone: new Map([[OWNER_PHONE, 'dono']]),
};

export const DONO: SessionUser = { id: 1, name: 'dono', role: 'ADMIN' };

/** Admins ativos por login; CAIXA e inativo simplesmente não estão aqui, como na consulta real. */
export class FakeActiveAdmins implements ActiveAdminReader {
  constructor(private readonly admins: Record<string, SessionUser>) {}

  findActiveAdmin(username: string): Promise<SessionUser | null> {
    return Promise.resolve(this.admins[username] ?? null);
  }
}

/** Guarda o que chegou em vez de responder. */
export class FakeMessageIntake implements MessageIntake {
  readonly accepted: ReceivedMessage[] = [];

  accept(message: ReceivedMessage): void {
    this.accepted.push(message);
  }
}

/** Guarda as linhas em vez de escrever no log. */
export class FakeWhatsappLog {
  readonly entries: WhatsappLogEntry[] = [];
  readonly write = (entry: WhatsappLogEntry): void => {
    this.entries.push(entry);
  };
}

export type StoredWhatsappMessage = NewWhatsappMessage & {
  id: number;
  status: 'RECEIVED' | 'ANSWERED' | 'FAILED';
  sentCount: number;
  answerMessageId: number | null;
  finishedAt: Date | null;
};

/** Tabela `whatsapp_messages` em memória, com o id da Meta único. */
export class FakeWhatsappMessages implements WhatsappMessageRepository {
  rows: StoredWhatsappMessage[] = [];

  seed(row: Partial<StoredWhatsappMessage> & NewWhatsappMessage) {
    const stored: StoredWhatsappMessage = {
      id: this.rows.length + 1,
      status: 'RECEIVED',
      sentCount: 0,
      answerMessageId: null,
      finishedAt: null,
      ...row,
    };
    this.rows.push(stored);
    return stored;
  }

  private byId(id: number): StoredWhatsappMessage {
    const row = this.rows.find((item) => item.id === id);
    if (!row) throw new Error(`linha ${id} não existe`);
    return row;
  }

  record(message: NewWhatsappMessage): Promise<number | null> {
    const known = this.rows.some((row) => row.metaId === message.metaId);
    return Promise.resolve(known ? null : this.seed(message).id);
  }

  async addSent(id: number): Promise<void> {
    this.byId(id).sentCount += 1;
  }

  async attachAnswer(id: number, answerId: number | null): Promise<void> {
    this.byId(id).answerMessageId = answerId;
  }

  async finish(
    id: number,
    result: { status: 'ANSWERED' | 'FAILED'; at: Date },
  ): Promise<void> {
    const row = this.byId(id);
    row.status = result.status;
    row.finishedAt = result.at;
  }

  lastAnswerId(userId: number, phone: string): Promise<number | null> {
    const last = this.rows.findLast(
      (row) =>
        row.userId === userId &&
        row.phone === phone &&
        row.answerMessageId !== null,
    );
    return Promise.resolve(last?.answerMessageId ?? null);
  }

  sentSince(since: Date): Promise<number> {
    const recent = this.rows.filter((row) => row.receivedAt >= since);
    return Promise.resolve(recent.reduce((sum, row) => sum + row.sentCount, 0));
  }

  failPending(at: Date): Promise<PendingMessage[]> {
    const pending = this.rows.filter((row) => row.status === 'RECEIVED');
    for (const row of pending) {
      row.status = 'FAILED';
      row.finishedAt = at;
    }
    return Promise.resolve(pending.map((row) => ({ ...row })));
  }

  deleteBefore(before: Date): Promise<number> {
    const kept = this.rows.filter((row) => row.receivedAt >= before);
    const removed = this.rows.length - kept.length;
    this.rows = kept;
    return Promise.resolve(removed);
  }
}

/** Envio de mentira: cada tentativa consome um desfecho (falha ou nulo = aceito); acabou a lista, aceita. */
export class FakeMessageSender implements MessageSender {
  readonly sent: {
    to: string;
    body: string;
    buttons?: MessageButton[];
    list?: MessageList;
  }[] = [];
  readonly typing: string[] = [];
  attempts = 0;
  typingFailure: Error | null = null;
  onSend: () => void = () => undefined;

  constructor(private readonly outcomes: (Error | null)[] = []) {}

  async sendText(to: string, body: string): Promise<void> {
    this.attempt();
    this.sent.push({ to, body });
  }

  async sendButtons(
    to: string,
    body: string,
    buttons: MessageButton[],
  ): Promise<void> {
    this.attempt();
    this.sent.push({ to, body, buttons });
  }

  async sendList(to: string, body: string, list: MessageList): Promise<void> {
    this.attempt();
    this.sent.push({ to, body, list });
  }

  private attempt(): void {
    this.attempts += 1;
    this.onSend();
    const failure = this.outcomes.shift();
    if (failure) throw failure;
  }

  async showTyping(metaId: string): Promise<void> {
    if (this.typingFailure) throw this.typingFailure;
    this.typing.push(metaId);
  }
}

/** Assistente de mentira: devolve as respostas combinadas (ou uma padrão, sem menu) e guarda o que foi pedido. */
export class FakeAssistantChat implements AssistantChat {
  readonly asked: string[] = [];
  readonly chosen: { answerId: number; entry: ChatMenuEntry }[] = [];
  readonly menus = new Map<number, ChatMenuEntry[]>();
  replies: (ChatAnswer | ChatNotice)[] = [];
  failure: Error | null = null;
  recovered = 0;

  async ask(_user: SessionUser, question: string) {
    this.asked.push(question);
    return this.nextReply();
  }

  async menuOf(_user: SessionUser, answerId: number) {
    return this.menus.get(answerId) ?? null;
  }

  async choose(_user: SessionUser, answerId: number, entry: ChatMenuEntry) {
    this.chosen.push({ answerId, entry });
    return this.nextReply();
  }

  async recover(): Promise<void> {
    this.recovered += 1;
  }

  private nextReply(): ChatAnswer | ChatNotice {
    if (this.failure) throw this.failure;
    const reply = this.replies.shift() ?? {
      kind: 'answer',
      messageId: 1000 + this.asked.length + this.chosen.length,
      sentence: 'Certo.',
      cardTexts: [],
      unverified: [],
      menu: [],
    };
    if (reply.kind === 'answer') this.menus.set(reply.messageId, reply.menu);
    return reply;
  }
}

/** Conversa da nota de mentira: devolve as respostas combinadas; sem nenhuma, o texto não é de nota. */
export class FakeInvoiceChat implements InvoiceChat {
  readonly photos: Uint8Array[] = [];
  readonly texts: string[] = [];
  readonly pressed: string[] = [];
  replies: InvoiceReply[] = [];
  /** A SEFAZ caiu na primeira tentativa. */
  waits = false;
  open = 0;
  askedUntil: string | null = null;

  async openCount(): Promise<number> {
    return this.open;
  }

  async askingUntil(): Promise<string | null> {
    return this.askedUntil;
  }

  async photo(
    _user: SessionUser,
    jpeg: Uint8Array,
    onWaiting: () => Promise<void>,
  ): Promise<InvoiceReply> {
    this.photos.push(jpeg);
    if (this.waits) await onWaiting();
    return this.nextReply();
  }

  async text(_user: SessionUser, text: string): Promise<InvoiceReply | null> {
    if (this.replies.length === 0) return null;
    this.texts.push(text);
    return this.nextReply();
  }

  async button(_user: SessionUser, id: string): Promise<InvoiceReply> {
    this.pressed.push(id);
    return this.nextReply();
  }

  private nextReply(): InvoiceReply {
    const reply = this.replies.shift();
    if (!reply) throw new Error('resposta da nota não combinada no teste');
    return reply;
  }
}

/** Mídia de mentira: sempre a mesma foto, ou a falha combinada. */
export class FakeMediaSource implements MediaSource {
  readonly asked: string[] = [];
  failure: Error | null = null;

  constructor(private readonly photo: Uint8Array) {}

  async download(imageId: string): Promise<Uint8Array> {
    this.asked.push(imageId);
    if (this.failure) throw this.failure;
    return this.photo;
  }
}
