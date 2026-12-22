import {
  ForbiddenException,
  Inject,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  ACTIVE_ADMIN_READER,
  type ActiveAdminReader,
} from '../auth/auth.api.js';
import type { SessionUser } from '../auth/session-user.js';
import { CLOCK, type Clock } from '../common/clock.js';
import {
  inboundEvents,
  type InboundMessage,
} from './domain/inbound-message.js';
import { phoneKey } from './domain/phone.js';
import { secretsMatch, signatureMatches } from './domain/signature.js';
import {
  WHATSAPP_MESSAGES,
  type WhatsappMessageRepository,
} from './persistence/whatsapp-message-repository.js';
import { WHATSAPP_LOG, errorName, type WhatsappLog } from './whatsapp-log.js';
import {
  WHATSAPP_SETTINGS,
  type WhatsappSettings,
} from './whatsapp-settings.js';

/** Mensagem de um ADMIN ativo, já registrada, pronta para responder. */
export type ReceivedMessage = {
  id: number;
  user: SessionUser;
  phone: string;
  metaId: string;
  sentAt: Date;
  text: string | null;
};

export const MESSAGE_INTAKE = Symbol('MESSAGE_INTAKE');

/** Só enfileira: a Meta espera o 200 em poucos segundos e a resposta da IA demora mais. */
export interface MessageIntake {
  accept(message: ReceivedMessage): void;
}

// Conta bloqueada (131031), pagamento (131042) e restrição por política (368): ninguém resolve pelo código.
const ACCOUNT_PROBLEMS = new Set([131031, 131042, 368]);

function parsedJson(rawBody: Buffer): unknown {
  try {
    return JSON.parse(rawBody.toString('utf8'));
  } catch {
    return null;
  }
}

/** Porta de entrada dos eventos da Meta: confere a origem, reconhece quem mandou e registra cada mensagem uma vez. */
@Injectable()
export class ReceiveWebhookService {
  constructor(
    @Inject(WHATSAPP_SETTINGS)
    private readonly settings: WhatsappSettings | null,
    @Inject(ACTIVE_ADMIN_READER) private readonly admins: ActiveAdminReader,
    @Inject(WHATSAPP_MESSAGES)
    private readonly messages: WhatsappMessageRepository,
    @Inject(MESSAGE_INTAKE) private readonly intake: MessageIntake,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(WHATSAPP_LOG) private readonly log: WhatsappLog,
  ) {}

  /**
   * Cadastro do webhook no painel da Meta: devolve o desafio se o token for o nosso.
   *
   * @example service.verify('segredo-verificacao', '12345') // '12345'
   */
  verify(token: unknown, challenge: unknown): string {
    const { verifyToken } = this.enabledSettings();
    // Só dígitos: devolver texto livre faria da rota um eco para qualquer conteúdo.
    const isNumber = typeof challenge === 'string' && /^\d+$/.test(challenge);
    if (isNumber && secretsMatch(token, verifyToken)) return challenge;
    throw new ForbiddenException('Verificação do webhook recusada');
  }

  /**
   * Evento assinado pela Meta. Volta logo: a resposta sai depois, pela fila.
   *
   * @example await service.receive(rawBody, headers['x-hub-signature-256'])
   */
  async receive(rawBody: unknown, signature: string | undefined) {
    const settings = this.enabledSettings();
    const signed =
      Buffer.isBuffer(rawBody) &&
      rawBody.length > 0 &&
      signatureMatches(rawBody, signature, settings.appSecret);
    if (!signed) throw new UnauthorizedException('Assinatura inválida');
    const events = inboundEvents(parsedJson(rawBody), settings.phoneNumberId);
    this.logProblems(events.withoutPhone, events.failedCodes);
    // Uma por vez: se a segunda falhar, a primeira já está na fila e o reenvio da Meta não a repete.
    for (const message of events.messages) {
      await this.register(message, settings);
    }
  }

  private enabledSettings(): WhatsappSettings {
    if (this.settings) return this.settings;
    throw new NotFoundException('Bot do WhatsApp desligado');
  }

  private logProblems(withoutPhone: number, failedCodes: number[]): void {
    if (withoutPhone > 0) {
      this.log({ event: 'whatsapp_sender_without_phone', count: withoutPhone });
    }
    for (const code of failedCodes) {
      const event = ACCOUNT_PROBLEMS.has(code)
        ? 'whatsapp_account_problem'
        : 'whatsapp_delivery_failed';
      this.log({ event, code });
    }
  }

  /** Falha do banco vira 500 sem detalhe, para a Meta reenviar; o log do Nest mostraria o telefone. */
  private async register(message: InboundMessage, settings: WhatsappSettings) {
    try {
      await this.recordAndQueue(message, settings);
    } catch (error) {
      this.log({ event: 'whatsapp_receive_failed', error: errorName(error) });
      throw new InternalServerErrorException('Falha ao registrar a mensagem');
    }
  }

  private async recordAndQueue(
    message: InboundMessage,
    settings: WhatsappSettings,
  ): Promise<void> {
    const { from: phone, metaId, sentAt, text } = message;
    const username = settings.usernameByPhone.get(phoneKey(phone));
    if (!username) return this.ignore(phone, 'unknown_phone');
    const user = await this.admins.findActiveAdmin(username);
    if (!user) return this.ignore(phone, 'not_active_admin');
    const receivedAt = this.clock();
    const row = { metaId, userId: user.id, phone, sentAt, receivedAt };
    const id = await this.messages.record(row);
    if (id !== null) {
      this.intake.accept({ id, user, phone, metaId, sentAt, text });
    }
  }

  private ignore(
    phone: string,
    reason: 'unknown_phone' | 'not_active_admin',
  ): void {
    this.log({ event: 'whatsapp_ignored', last4: phone.slice(-4), reason });
  }
}
