import { Inject, Injectable } from '@nestjs/common';
import type { ChatAnswer } from '../assistant/assistant.api.js';
import { BUSINESS_TIMEZONE, CLOCK, type Clock } from '../common/clock.js';
import { allowanceWarning, freeMonthStart } from './domain/free-allowance.js';
import { replyMessages } from './domain/reply-text.js';
import {
  MESSAGE_SENDER,
  SendFailure,
  type MessageSender,
} from './message-sender.js';
import {
  WHATSAPP_MESSAGES,
  type WhatsappMessageRepository,
} from './persistence/whatsapp-message-repository.js';
import { WHATSAPP_LOG, type WhatsappLog } from './whatsapp-log.js';

/** A linha da mensagem recebida e o celular de onde ela veio. */
export type ReplyTarget = { id: number; phone: string };

/** Espera trocável no teste. */
export type Wait = (ms: number) => Promise<void>;
export const WAIT = Symbol('WAIT');

const RETRY_AFTER_MS = 5000;

/** Envia a resposta em até 3 mensagens, conta cada uma e guarda de qual resposta é o menu mostrado. */
@Injectable()
export class SendReplyService {
  constructor(
    @Inject(MESSAGE_SENDER) private readonly sender: MessageSender,
    @Inject(WHATSAPP_MESSAGES)
    private readonly messages: WhatsappMessageRepository,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(BUSINESS_TIMEZONE) private readonly timeZone: string,
    @Inject(WHATSAPP_LOG) private readonly log: WhatsappLog,
    @Inject(WAIT) private readonly wait: Wait,
  ) {}

  /**
   * Resposta do assistente com o menu. Lança `SendFailure` na primeira parte que não sair.
   *
   * @example await replies.sendAnswer({ id: 7, phone: '5511900000001' }, answer)
   */
  async sendAnswer(target: ReplyTarget, answer: ChatAnswer): Promise<void> {
    const plain = replyMessages(answer, null);
    const warning = await this.warningFor(plain.length);
    const parts = warning ? replyMessages(answer, warning) : plain;
    for (const part of parts.slice(0, -1)) await this.deliver(target, part);
    // Ligar antes de enviar: o dono pode responder "2" antes de o envio voltar.
    await this.messages.attachAnswer(target.id, answer.messageId);
    try {
      await this.deliver(target, parts.at(-1) ?? '');
    } catch (error) {
      await this.detachUnseen(target, error);
      throw error;
    }
  }

  /**
   * Texto fixo, sem menu: o menu anterior continua valendo.
   *
   * @example await replies.sendNotice(target, 'Por enquanto só respondo perguntas em texto.')
   */
  async sendNotice(target: ReplyTarget, text: string): Promise<void> {
    const warning = await this.warningFor(1);
    await this.deliver(target, warning ? `${text}\n\n${warning}` : text);
  }

  private async warningFor(sending: number): Promise<string | null> {
    const since = freeMonthStart(this.clock(), this.timeZone);
    return allowanceWarning(await this.messages.sentSince(since), sending);
  }

  /** O menu que com certeza não apareceu não pode valer para o próximo número. */
  private async detachUnseen(
    target: ReplyTarget,
    error: unknown,
  ): Promise<void> {
    if (!(error instanceof SendFailure) || !error.undelivered) return;
    await this.messages.attachAnswer(target.id, null);
  }

  private async deliver(target: ReplyTarget, body: string): Promise<void> {
    try {
      await this.sendWithRetry(target.phone, body);
    } catch (error) {
      if (error instanceof SendFailure && error.cause === 'token') {
        this.log({ event: 'whatsapp_token_rejected', messageId: target.id });
      }
      throw error;
    }
    await this.messages.addSent(target.id);
  }

  private async sendWithRetry(phone: string, body: string): Promise<void> {
    try {
      await this.sender.sendText(phone, body);
    } catch (error) {
      const temporary =
        error instanceof SendFailure && error.cause === 'temporary';
      if (!temporary) throw error;
      await this.wait(RETRY_AFTER_MS);
      await this.sender.sendText(phone, body);
    }
  }
}
