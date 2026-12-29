import { Module } from '@nestjs/common';
import { AssistantModule } from '../assistant/assistant.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { BUSINESS_CLOCK_PROVIDERS } from '../common/clock-providers.js';
import { BotActionsModule } from '../bot-actions/bot-actions.module.js';
import { InvoiceChatModule } from '../invoice-chat/invoice-chat.module.js';
import { ActionMessageService } from './action-message.service.js';
import { AnswerMessageService } from './answer-message.service.js';
import { InvoiceMessageService } from './invoice-message.service.js';
import { MEDIA_SOURCE } from './media-source.js';
import { MESSAGE_SENDER } from './message-sender.js';
import {
  MEDIA_FETCH,
  MetaMediaSource,
  type MediaFetch,
} from './meta/meta-media-source.js';
import {
  META_FETCH,
  MetaMessageSender,
  type MetaFetch,
} from './meta/meta-message-sender.js';
import { OutageNoticeService } from './outage-notice.service.js';
import { PrismaWhatsappMessageRepository } from './persistence/prisma-whatsapp-message.repository.js';
import { WHATSAPP_MESSAGES } from './persistence/whatsapp-message-repository.js';
import {
  MESSAGE_INTAKE,
  ReceiveWebhookService,
} from './receive-webhook.service.js';
import { SendReplyService, WAIT, type Wait } from './send-reply.service.js';
import { UserQueue } from './user-queue.js';
import { WHATSAPP_LOG, jsonWhatsappLog } from './whatsapp-log.js';
import {
  WHATSAPP_PROBLEM,
  WHATSAPP_SETTINGS,
  readWhatsappSettings,
} from './whatsapp-settings.js';
import { WhatsappController } from './whatsapp.controller.js';

const nodeFetch: MetaFetch = (url, init) => fetch(url, init);
const nodeMediaFetch: MediaFetch = (url, init) => fetch(url, init);
const wait: Wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Bot do WhatsApp: recebe da Meta e responde pelas portas públicas do assistente, da nota e dos lançamentos. */
@Module({
  imports: [AssistantModule, AuthModule, BotActionsModule, InvoiceChatModule],
  controllers: [WhatsappController],
  providers: [
    {
      provide: WHATSAPP_SETTINGS,
      useFactory: () => readWhatsappSettings(process.env).settings,
    },
    {
      provide: WHATSAPP_PROBLEM,
      useFactory: () => readWhatsappSettings(process.env).problem,
    },
    ...BUSINESS_CLOCK_PROVIDERS,
    { provide: WHATSAPP_MESSAGES, useClass: PrismaWhatsappMessageRepository },
    { provide: WHATSAPP_LOG, useValue: jsonWhatsappLog },
    { provide: META_FETCH, useValue: nodeFetch },
    { provide: MESSAGE_SENDER, useClass: MetaMessageSender },
    { provide: MEDIA_FETCH, useValue: nodeMediaFetch },
    { provide: MEDIA_SOURCE, useClass: MetaMediaSource },
    { provide: WAIT, useValue: wait },
    { provide: MESSAGE_INTAKE, useClass: AnswerMessageService },
    ActionMessageService,
    InvoiceMessageService,
    UserQueue,
    SendReplyService,
    OutageNoticeService,
    ReceiveWebhookService,
  ],
})
export class WhatsappModule {}
