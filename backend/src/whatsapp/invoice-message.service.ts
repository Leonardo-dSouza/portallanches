import { Inject, Injectable } from '@nestjs/common';
import {
  INVOICE_CHAT,
  type InvoiceChat,
  type InvoiceReply,
} from '../invoice-chat/invoice-chat.api.js';
import {
  MEDIA_SOURCE,
  MediaFailure,
  type MediaSource,
} from './media-source.js';
import type { ReceivedMessage } from './receive-webhook.service.js';
import { SendReplyService } from './send-reply.service.js';
import { WHATSAPP_LOG, type WhatsappLog } from './whatsapp-log.js';

const WAITING_TEXT =
  'A SEFAZ está demorando. Vou tentar de novo por até 30 segundos.';
const MEDIA_TEXT: Record<MediaFailure['cause'], string> = {
  unsupported: 'Não consigo abrir esse tipo de imagem. Mande uma foto comum.',
  tooLarge: 'Essa foto é grande demais. Mande uma de até 5 MB.',
  unavailable: 'Não consegui baixar a foto. Mande de novo, por favor.',
};

/** Leva a foto, o botão ou o texto recebido à conversa da nota. */
@Injectable()
export class InvoiceMessageService {
  constructor(
    @Inject(INVOICE_CHAT) private readonly invoices: InvoiceChat,
    @Inject(MEDIA_SOURCE) private readonly media: MediaSource,
    @Inject(SendReplyService) private readonly replies: SendReplyService,
    @Inject(WHATSAPP_LOG) private readonly log: WhatsappLog,
  ) {}

  /**
   * Nulo: a mensagem não é de nota.
   *
   * @example await invoiceMessages.replyTo(message) // { text: 'Exemplo · 18/10 · …', buttons: [...] }
   */
  async replyTo(message: ReceivedMessage): Promise<InvoiceReply | null> {
    const { user, text, imageId, buttonId } = message;
    const onWaiting = () => this.replies.sendNotice(message, WAITING_TEXT);
    if (imageId !== null) return this.photo(message, imageId, onWaiting);
    if (buttonId !== null) return this.invoices.button(user, buttonId);
    return text === null ? null : this.invoices.text(user, text, onWaiting);
  }

  private async photo(
    { id: messageId, user }: ReceivedMessage,
    imageId: string,
    onWaiting: () => Promise<void>,
  ): Promise<InvoiceReply> {
    try {
      const jpeg = await this.media.download(imageId);
      return await this.invoices.photo(user, jpeg, onWaiting);
    } catch (error) {
      if (!(error instanceof MediaFailure)) throw error;
      const { cause, code } = error;
      this.log({ event: 'whatsapp_media_failed', messageId, error: code });
      return { text: MEDIA_TEXT[cause], buttons: [] };
    }
  }
}
