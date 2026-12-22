import {
  Inject,
  Injectable,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import {
  ASSISTANT_CHAT,
  idleCutoff,
  type AssistantChat,
} from '../assistant/assistant.api.js';
import { CLOCK, type Clock } from '../common/clock.js';
import { failureLabel } from './message-sender.js';
import {
  WHATSAPP_MESSAGES,
  type PendingMessage,
  type WhatsappMessageRepository,
} from './persistence/whatsapp-message-repository.js';
import { SendReplyService } from './send-reply.service.js';
import { WHATSAPP_LOG, errorName, type WhatsappLog } from './whatsapp-log.js';
import {
  WHATSAPP_PROBLEM,
  WHATSAPP_SETTINGS,
  type WhatsappSettings,
} from './whatsapp-settings.js';

const OUTAGE_TEXT = 'Fiquei fora do ar. Pergunte de novo, por favor.';
const HOUR_MS = 60 * 60 * 1000;
/** Depois de 24 h da última mensagem da pessoa, a Meta recusa texto livre. */
const REPLY_WINDOW_MS = 24 * HOUR_MS;

/** Queda do servidor: fecha o que ficou aberto e avisa quem perguntou, no máximo uma vez por hora. */
@Injectable()
export class OutageNoticeService implements OnApplicationBootstrap {
  private readonly lastNotice = new Map<number, number>();

  constructor(
    @Inject(WHATSAPP_SETTINGS)
    private readonly settings: WhatsappSettings | null,
    @Inject(WHATSAPP_PROBLEM) private readonly problem: string | null,
    @Inject(ASSISTANT_CHAT) private readonly chat: AssistantChat,
    @Inject(WHATSAPP_MESSAGES)
    private readonly messages: WhatsappMessageRepository,
    @Inject(SendReplyService) private readonly replies: SendReplyService,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(WHATSAPP_LOG) private readonly log: WhatsappLog,
  ) {}

  /** Roda antes de o servidor escutar: uma mensagem nova não pode ser confundida com as interrompidas. */
  async onApplicationBootstrap(): Promise<void> {
    if (this.problem) {
      this.log({ event: 'whatsapp_disabled', problem: this.problem });
    }
    try {
      const interrupted = await this.closeInterrupted();
      // Sem esperar: a Meta lenta não pode atrasar a subida do caixa.
      void this.notifyAll(interrupted);
    } catch (error) {
      this.log({ event: 'whatsapp_startup_failed', error: errorName(error) });
    }
  }

  /**
   * Avisa que a pergunta se perdeu. Não avisa quem já recebeu parte da resposta, foi avisado há menos de 1 h ou
   * escreveu há mais de 24 h.
   *
   * @example await outage.notify({ id: 7, userId: 1, phone: '5511900000001', sentCount: 0, sentAt })
   */
  async notify(message: PendingMessage): Promise<void> {
    const now = this.clock().getTime();
    const tooOld = now - message.sentAt.getTime() > REPLY_WINDOW_MS;
    const last = this.lastNotice.get(message.userId);
    const recentlyTold = last !== undefined && now - last <= HOUR_MS;
    if (message.sentCount > 0 || tooOld || recentlyTold) return;
    this.lastNotice.set(message.userId, now);
    try {
      await this.replies.sendNotice(message, OUTAGE_TEXT);
    } catch (error) {
      const label = failureLabel(error);
      const { id: messageId } = message;
      this.log({ event: 'whatsapp_answer_failed', messageId, error: label });
    }
  }

  private async closeInterrupted(): Promise<PendingMessage[]> {
    const now = this.clock();
    await this.chat.recover();
    await this.messages.deleteBefore(idleCutoff(now));
    return this.settings ? this.messages.failPending(now) : [];
  }

  private async notifyAll(messages: PendingMessage[]): Promise<void> {
    for (const message of messages) await this.notify(message);
  }
}
