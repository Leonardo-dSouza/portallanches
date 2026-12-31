import { Inject, Injectable } from '@nestjs/common';
import {
  ACTION_PREFIX,
  BOT_ACTIONS,
  type ActionReply,
  type BotActions,
  type MenuQuestion,
} from '../bot-actions/bot-actions.api.js';
import {
  INVOICE_CHAT,
  type InvoiceChat,
} from '../invoice-chat/invoice-chat.api.js';
import type { ReceivedMessage } from './receive-webhook.service.js';
import { SendReplyService } from './send-reply.service.js';

/** Leva o texto, o botão ou a escolha da lista à conversa dos lançamentos. */
@Injectable()
export class ActionMessageService {
  constructor(
    @Inject(BOT_ACTIONS) private readonly actions: BotActions,
    @Inject(INVOICE_CHAT) private readonly invoices: InvoiceChat,
    @Inject(SendReplyService) private readonly replies: SendReplyService,
  ) {}

  /**
   * @example actionMessages.invoiceShown(message) // a próxima "ajuda" é a da nota
   */
  invoiceShown({ user }: ReceivedMessage): void {
    this.actions.invoiceShown(user);
  }

  /**
   * Nulo: a mensagem não é de lançamento; segue para a nota e o assistente. Foto é sempre nota.
   *
   * @example await actionMessages.replyTo(message) // { text: 'Qual item é?', buttons: [], list }
   */
  async replyTo(
    message: ReceivedMessage,
  ): Promise<ActionReply | MenuQuestion | null> {
    const { user, text, imageId, buttonId } = message;
    const isOurs = buttonId === null || buttonId.startsWith(ACTION_PREFIX);
    const isEmpty = buttonId === null && text === null;
    if (imageId !== null || !isOurs || isEmpty) {
      await this.actions.lookAway(user);
      return null;
    }
    const moment = {
      openInvoices: await this.invoices.openCount(user),
      invoiceAskedUntil: await this.invoices.askingUntil(user),
      sparing: (await this.replies.allowance()) !== 'free',
    };
    return buttonId === null
      ? this.actions.text(user, text ?? '', moment)
      : this.actions.button(user, buttonId, moment);
  }
}
