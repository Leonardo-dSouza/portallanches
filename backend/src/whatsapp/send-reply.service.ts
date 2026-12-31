import { Inject, Injectable } from '@nestjs/common';
import type { ChatAnswer } from '../assistant/assistant.api.js';
import type { ActionReply } from '../bot-actions/bot-actions.api.js';
import type { InvoiceReply } from '../invoice-chat/invoice-chat.api.js';
import { BUSINESS_TIMEZONE, CLOCK, type Clock } from '../common/clock.js';
import {
  allowanceOf,
  allowanceWarning,
  freeMonthStart,
  type Allowance,
} from './domain/free-allowance.js';
import { replyMessages, textParts } from './domain/reply-text.js';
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
/** Limite da Meta para o corpo de uma mensagem com botões. */
const BUTTONS_BODY_MAX_LENGTH = 1024;
const INVOICE_AFTER_TEXT = 'Confirma a nota?';
const ACTION_AFTER_TEXT = 'O que você quer fazer?';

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
    for (const part of parts.slice(0, -1)) await this.deliverText(target, part);
    // Ligar antes de enviar: o dono pode responder "2" antes de o envio voltar.
    await this.messages.attachAnswer(target.id, answer.messageId);
    try {
      await this.deliverText(target, parts.at(-1) ?? '');
    } catch (error) {
      await this.detachUnseen(target, error);
      throw error;
    }
  }

  /**
   * Texto fixo, sem menu: o menu anterior continua valendo.
   *
   * @example await replies.sendNotice(target, 'Ocupado com a pergunta anterior.')
   */
  async sendNotice(target: ReplyTarget, text: string): Promise<void> {
    const warning = await this.warningFor(1);
    await this.deliverText(target, warning ? `${text}\n\n${warning}` : text);
  }

  /**
   * Resposta da nota: a lista de itens, se houver, e depois o texto com os botões ou a lista de escolhas. O menu do assistente continua
   * valendo.
   *
   * @example await replies.sendInvoice(target, { note: '*Exemplo · 18/10 · …', text: '*Total: …', buttons })
   */
  sendInvoice(target: ReplyTarget, reply: InvoiceReply): Promise<void> {
    return this.sendReply(target, reply, INVOICE_AFTER_TEXT);
  }

  /**
   * Resposta de um lançamento: texto, botões ou lista. O menu do assistente continua valendo.
   *
   * @example await replies.sendAction(target, { text: 'Qual item é?', buttons: [], list })
   */
  sendAction(target: ReplyTarget, reply: ActionReply): Promise<void> {
    return this.sendReply(target, reply, ACTION_AFTER_TEXT);
  }

  /** Quanto resta das mensagens grátis do mês. */
  async allowance(): Promise<Allowance> {
    return allowanceOf(await this.sentThisMonth());
  }

  private async sendReply(
    target: ReplyTarget,
    reply: InvoiceReply,
    askedAfter: string,
  ): Promise<void> {
    const { text, list } = reply;
    if (!list) return this.sendWithButtons(target, reply, askedAfter);
    const warning = await this.warningFor(1);
    const body = warning ? `${text}\n\n${warning}` : text;
    await this.deliver(target, () =>
      this.sender.sendList(target.phone, body, list),
    );
  }

  private async sendWithButtons(
    target: ReplyTarget,
    { note = '', text, buttons }: InvoiceReply,
    askedAfter: string,
  ): Promise<void> {
    const noteParts = textParts(note);
    const count = noteParts.length + textParts(text).length;
    const warning = await this.warningFor(count);
    const body = warning ? `${text}\n\n${warning}` : text;
    for (const part of noteParts) await this.deliverText(target, part);
    const oneMessage =
      buttons.length > 0 && body.length <= BUTTONS_BODY_MAX_LENGTH;
    if (!oneMessage)
      for (const part of textParts(body)) await this.deliverText(target, part);
    if (buttons.length === 0) return;
    const asked = oneMessage ? body : askedAfter;
    await this.deliver(target, () =>
      this.sender.sendButtons(target.phone, asked, buttons),
    );
  }

  private async warningFor(sending: number): Promise<string | null> {
    return allowanceWarning(await this.sentThisMonth(), sending);
  }

  /** Quando a cota deste mês começou. */
  monthStart(): Date {
    return freeMonthStart(this.clock(), this.timeZone);
  }

  private sentThisMonth(): Promise<number> {
    return this.messages.sentSince(this.monthStart());
  }

  /** O menu que com certeza não apareceu não pode valer para o próximo número. */
  private async detachUnseen(
    target: ReplyTarget,
    error: unknown,
  ): Promise<void> {
    if (!(error instanceof SendFailure) || !error.undelivered) return;
    await this.messages.attachAnswer(target.id, null);
  }

  private deliverText(target: ReplyTarget, body: string): Promise<void> {
    return this.deliver(target, () => this.sender.sendText(target.phone, body));
  }

  private async deliver(
    target: ReplyTarget,
    send: () => Promise<void>,
  ): Promise<void> {
    try {
      await this.sendWithRetry(send);
    } catch (error) {
      if (error instanceof SendFailure && error.cause === 'token') {
        this.log({ event: 'whatsapp_token_rejected', messageId: target.id });
      }
      throw error;
    }
    await this.messages.addSent(target.id);
  }

  private async sendWithRetry(send: () => Promise<void>): Promise<void> {
    try {
      await send();
    } catch (error) {
      const temporary =
        error instanceof SendFailure && error.cause === 'temporary';
      if (!temporary) throw error;
      await this.wait(RETRY_AFTER_MS);
      await send();
    }
  }
}
