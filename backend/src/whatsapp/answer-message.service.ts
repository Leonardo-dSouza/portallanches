import { Inject, Injectable } from '@nestjs/common';
import {
  ASSISTANT_CHAT,
  STALE_QUERY_TEXT,
  idleCutoff,
  type AssistantChat,
  type ChatAnswer,
  type ChatNotice,
} from '../assistant/assistant.api.js';
import { CLOCK, type Clock } from '../common/clock.js';
import type { InvoiceReply } from '../invoice-chat/invoice-chat.api.js';
import { choiceRangeText } from './domain/reply-text.js';
import { InvoiceMessageService } from './invoice-message.service.js';
import {
  MESSAGE_SENDER,
  failureLabel,
  type MessageSender,
} from './message-sender.js';
import { OutageNoticeService } from './outage-notice.service.js';
import {
  WHATSAPP_MESSAGES,
  type WhatsappMessageRepository,
} from './persistence/whatsapp-message-repository.js';
import type {
  MessageIntake,
  ReceivedMessage,
} from './receive-webhook.service.js';
import { SendReplyService } from './send-reply.service.js';
import { UserQueue } from './user-queue.js';
import { WHATSAPP_LOG, type WhatsappLog } from './whatsapp-log.js';

const ONLY_TEXT = 'Respondo perguntas em texto e leio fotos de cupom fiscal.';
const FAILED_TEXT =
  'Não consegui responder agora. Tente de novo daqui a pouco.';
/** A Meta reenvia por 7 dias: responder "vendas de hoje" horas depois daria o número errado. */
const STALE_AFTER_MS = 60 * 60 * 1000;
const MENU_CHOICE = /^(\d{1,3})[.)]?$/;

/** O que enviar: do assistente, um aviso ou a conversa da nota. */
type Reply =
  ChatAnswer | ChatNotice | { kind: 'invoice'; invoice: InvoiceReply };

const noticeOf = (text: string): ChatNotice => ({ kind: 'notice', text });

/** Responde cada mensagem recebida, uma por vez para cada usuário, e fecha a linha dela. */
@Injectable()
export class AnswerMessageService implements MessageIntake {
  constructor(
    @Inject(ASSISTANT_CHAT) private readonly chat: AssistantChat,
    @Inject(InvoiceMessageService)
    private readonly invoices: InvoiceMessageService,
    @Inject(WHATSAPP_MESSAGES)
    private readonly messages: WhatsappMessageRepository,
    @Inject(MESSAGE_SENDER) private readonly sender: MessageSender,
    @Inject(SendReplyService) private readonly replies: SendReplyService,
    @Inject(OutageNoticeService) private readonly outage: OutageNoticeService,
    @Inject(UserQueue) private readonly queue: UserQueue,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(WHATSAPP_LOG) private readonly log: WhatsappLog,
  ) {}

  accept(message: ReceivedMessage): void {
    this.queue.add(message.user.id, () => this.process(message));
  }

  private async process(message: ReceivedMessage): Promise<void> {
    try {
      const status = await this.statusAfterReply(message);
      const now = this.clock();
      await this.messages.finish(message.id, { status, at: now });
      await this.messages.deleteBefore(idleCutoff(now));
    } catch (error) {
      this.logFailure(message, error);
    }
  }

  private async statusAfterReply(
    message: ReceivedMessage,
  ): Promise<'ANSWERED' | 'FAILED'> {
    const age = this.clock().getTime() - message.sentAt.getTime();
    if (age > STALE_AFTER_MS) {
      const { id, user, phone, sentAt } = message;
      const pending = { id, userId: user.id, phone, sentCount: 0, sentAt };
      await this.outage.notify(pending);
      return 'FAILED';
    }
    // Enfeite: se falhar, a resposta sai do mesmo jeito.
    await this.sender.showTyping(message.metaId).catch(() => undefined);
    const reply = await this.replyOrNull(message);
    const sent = await this.send(message, reply ?? noticeOf(FAILED_TEXT));
    return reply && sent ? 'ANSWERED' : 'FAILED';
  }

  /** Nulo: algo quebrou antes de haver o que enviar. */
  private async replyOrNull(message: ReceivedMessage): Promise<Reply | null> {
    try {
      return await this.replyTo(message);
    } catch (error) {
      this.logFailure(message, error);
      return null;
    }
  }

  /** A nota vem primeiro: o texto dela não pode chegar à IA. */
  private async replyTo(message: ReceivedMessage): Promise<Reply> {
    const invoice = await this.invoices.replyTo(message);
    if (invoice) return { kind: 'invoice', invoice };
    if (message.text === null) return noticeOf(ONLY_TEXT);
    const choice = MENU_CHOICE.exec(message.text.trim());
    const chosen = choice
      ? await this.replyToChoice(message, Number(choice[1]))
      : null;
    return chosen ?? this.chat.ask(message.user, message.text);
  }

  /** Nulo quando não há menu nesse celular: o número é uma pergunta comum. */
  private async replyToChoice(
    { user, phone }: ReceivedMessage,
    choice: number,
  ): Promise<ChatAnswer | ChatNotice | null> {
    const answerId = await this.messages.lastAnswerId(user.id, phone);
    if (answerId === null) return null;
    const menu = await this.chat.menuOf(user, answerId);
    if (menu === null) return noticeOf(STALE_QUERY_TEXT);
    if (menu.length === 0) return null;
    const entry = menu.at(choice - 1);
    if (choice === 0 || !entry) return noticeOf(choiceRangeText(menu.length));
    return this.chat.choose(user, answerId, entry);
  }

  /** Falha no envio não manda outro texto: ou a Meta recusa de novo, ou a resposta já saiu em parte. */
  private async send(message: ReceivedMessage, reply: Reply): Promise<boolean> {
    try {
      await this.dispatch(message, reply);
      return true;
    } catch (error) {
      this.logFailure(message, error);
      return false;
    }
  }

  private dispatch(message: ReceivedMessage, reply: Reply): Promise<void> {
    switch (reply.kind) {
      case 'answer':
        return this.replies.sendAnswer(message, reply);
      case 'invoice':
        return this.replies.sendInvoice(message, reply.invoice);
      case 'notice':
        return this.replies.sendNotice(message, reply.text);
    }
  }

  private logFailure({ id }: ReceivedMessage, error: unknown): void {
    const label = failureLabel(error);
    this.log({ event: 'whatsapp_answer_failed', messageId: id, error: label });
  }
}
