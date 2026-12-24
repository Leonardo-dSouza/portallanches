import { createHmac } from 'node:crypto';
import { APP_GUARD } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { ACTIVE_ADMIN_READER } from '../auth/auth.api.js';
import { AuthGuard } from '../auth/auth.guard.js';
import { AuthService } from '../auth/auth.service.js';
import { CLOCK } from '../common/clock.js';
import { setupHttpServer } from '../common/http-setup.js';
import { WHATSAPP_MESSAGES } from './persistence/whatsapp-message-repository.js';
import {
  MESSAGE_INTAKE,
  ReceiveWebhookService,
} from './receive-webhook.service.js';
import {
  OWNER_PHONE,
  SENT_AT,
  imageMessage,
  messagesEvent,
  textMessage,
  valueEvent,
} from './webhook-payloads.fixture.js';
import {
  DONO,
  FakeActiveAdmins,
  FakeMessageIntake,
  FakeWhatsappLog,
  FakeWhatsappMessages,
  WHATSAPP_TEST_SETTINGS,
} from './whatsapp-fakes.fixture.js';
import { WHATSAPP_LOG } from './whatsapp-log.js';
import {
  WHATSAPP_SETTINGS,
  type WhatsappSettings,
} from './whatsapp-settings.js';
import { WhatsappController } from './whatsapp.controller.js';

const ROUTE = '/webhook/whatsapp';
const NOW = new Date(SENT_AT.getTime() + 2000);
const DEMOTED_PHONE = '5511900000002';
const SETTINGS: WhatsappSettings = {
  ...WHATSAPP_TEST_SETTINGS,
  usernameByPhone: new Map([
    [OWNER_PHONE, 'dono'],
    [DEMOTED_PHONE, 'caixa'],
  ]),
};

/** Ninguém tem sessão: o webhook não pode depender dela. */
class FakeNoSessions {
  authenticate(): undefined {
    return undefined;
  }
}

const signatureOf = (body: string) =>
  `sha256=${createHmac('sha256', SETTINGS.appSecret).update(body).digest('hex')}`;

describe('rota /webhook/whatsapp', () => {
  let app: NestExpressApplication | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  async function start(settings: WhatsappSettings | null = SETTINGS) {
    const fakes = {
      messages: new FakeWhatsappMessages(),
      intake: new FakeMessageIntake(),
      log: new FakeWhatsappLog(),
    };
    const moduleRef = await Test.createTestingModule({
      controllers: [WhatsappController],
      providers: [
        ReceiveWebhookService,
        { provide: WHATSAPP_SETTINGS, useValue: settings },
        { provide: WHATSAPP_MESSAGES, useValue: fakes.messages },
        { provide: MESSAGE_INTAKE, useValue: fakes.intake },
        { provide: WHATSAPP_LOG, useValue: fakes.log.write },
        {
          provide: ACTIVE_ADMIN_READER,
          useValue: new FakeActiveAdmins({ dono: DONO }),
        },
        { provide: CLOCK, useValue: () => NOW },
        { provide: AuthService, useClass: FakeNoSessions },
        { provide: APP_GUARD, useClass: AuthGuard },
      ],
    }).compile();
    const started = moduleRef.createNestApplication<NestExpressApplication>({
      logger: false,
    });
    app = started;
    setupHttpServer(started);
    await started.init();
    const post = (body: string, signature?: string, path = ROUTE) => {
      const pending = request(started.getHttpServer())
        .post(path)
        .set('Content-Type', 'application/json');
      if (signature) pending.set('X-Hub-Signature-256', signature);
      return pending.send(body);
    };
    const deliver = (event: unknown) => {
      const body = JSON.stringify(event);
      return post(body, signatureOf(body));
    };
    const verify = (query: Record<string, string>) =>
      request(started.getHttpServer()).get(ROUTE).query(query);
    return { ...fakes, post, deliver, verify };
  }

  const handshake = (token: string, challenge = '12345') => ({
    'hub.mode': 'subscribe',
    'hub.verify_token': token,
    'hub.challenge': challenge,
  });

  it('verificação: token certo devolve o desafio em texto puro', async () => {
    const { verify } = await start();

    const response = await verify(handshake(SETTINGS.verifyToken)).expect(200);

    expect(response.text).toBe('12345');
    expect(response.headers['content-type']).toContain('text/plain');
  });

  it('verificação: token errado ou ausente e desafio que não é número dão 403', async () => {
    const { verify } = await start();

    await verify(handshake('errado')).expect(403);
    await verify({}).expect(403);
    await verify(handshake(SETTINGS.verifyToken, '<b>1</b>')).expect(403);
  });

  it('mensagem assinada, sem sessão: registra, entrega para responder e devolve 200', async () => {
    const { deliver, intake, messages } = await start();

    await deliver(messagesEvent(textMessage('quanto vendi?'))).expect(200);

    expect(intake.accepted).toEqual([
      {
        id: 1,
        user: DONO,
        phone: OWNER_PHONE,
        metaId: 'wamid.UM',
        sentAt: SENT_AT,
        text: 'quanto vendi?',
        imageId: null,
        buttonId: null,
      },
    ]);
    expect(messages.rows).toMatchObject([
      { userId: DONO.id, phone: OWNER_PHONE, receivedAt: NOW },
    ]);
  });

  it('assinatura ausente ou errada, corpo vazio ou lido como JSON: 401 e nada registrado', async () => {
    const { post, messages } = await start();
    const body = JSON.stringify(messagesEvent(textMessage('oi')));

    await post(body).expect(401);
    await post(body, signatureOf(`${body} `)).expect(401);
    await post('', signatureOf('')).expect(401);
    await post(body, signatureOf(body), `${ROUTE}/`).expect(401);

    expect(messages.rows).toEqual([]);
  });

  it('a mesma foto duas vezes: a nota é lida uma vez só', async () => {
    const { deliver, intake } = await start();

    await deliver(messagesEvent(imageMessage()));
    await deliver(messagesEvent(imageMessage()));

    expect(intake.accepted).toMatchObject([{ imageId: '100300' }]);
  });

  it('a mesma mensagem duas vezes: 200 nas duas e uma resposta só', async () => {
    const { deliver, intake } = await start();
    const event = messagesEvent(textMessage('oi'));

    await deliver(event).expect(200);
    await deliver(event).expect(200);

    expect(intake.accepted).toHaveLength(1);
  });

  it('celular fora da lista: 200, nada registrado, e o log só tem os 4 últimos dígitos', async () => {
    const { deliver, intake, messages, log } = await start();
    const stranger = textMessage('oi', { from: '5511977776666' });

    await deliver(messagesEvent(stranger)).expect(200);

    expect(intake.accepted).toEqual([]);
    expect(messages.rows).toEqual([]);
    expect(log.entries).toEqual([
      { event: 'whatsapp_ignored', last4: '6666', reason: 'unknown_phone' },
    ]);
  });

  it('login que virou CAIXA ou foi desativado: 200 e nenhuma resposta', async () => {
    const { deliver, intake, messages, log } = await start();
    const demoted = textMessage('oi', { from: DEMOTED_PHONE });

    await deliver(messagesEvent(demoted)).expect(200);

    expect(intake.accepted).toEqual([]);
    expect(messages.rows).toEqual([]);
    expect(log.entries).toMatchObject([{ reason: 'not_active_admin' }]);
  });

  it('entrega que falhou depois: só o código; conta restrita ganha evento próprio', async () => {
    const { deliver, log } = await start();
    const failed = (code: number) => ({
      id: 'wamid.X',
      status: 'failed',
      recipient_id: OWNER_PHONE,
      errors: [{ code }],
    });

    await deliver(
      valueEvent({ statuses: [failed(131047), failed(131042)] }),
    ).expect(200);

    expect(log.entries).toEqual([
      { event: 'whatsapp_delivery_failed', code: 131047 },
      { event: 'whatsapp_account_problem', code: 131042 },
    ]);
  });

  it('mensagem sem celular: só a contagem no log', async () => {
    const { deliver, log } = await start();

    await deliver(messagesEvent(textMessage('oi', { from: undefined }))).expect(
      200,
    );

    expect(log.entries).toEqual([
      { event: 'whatsapp_sender_without_phone', count: 1 },
    ]);
  });

  it('assinado mas fora de JSON: 200 e nada registrado', async () => {
    const { post, messages } = await start();

    await post('oi', signatureOf('oi')).expect(200);

    expect(messages.rows).toEqual([]);
  });

  it('banco fora ao registrar: 500, para a Meta reenviar', async () => {
    const { deliver, messages, intake, log } = await start();
    const failure = new TypeError(`banco fora: ${OWNER_PHONE}`);
    messages.record = () => Promise.reject(failure);

    await deliver(messagesEvent(textMessage('oi'))).expect(500);

    expect(intake.accepted).toEqual([]);
    expect(log.entries).toEqual([
      { event: 'whatsapp_receive_failed', error: 'TypeError' },
    ]);
  });

  it('sem as variáveis, a rota não existe: 404', async () => {
    const { deliver, verify } = await start(null);

    await deliver(messagesEvent(textMessage('oi'))).expect(404);
    await verify(handshake(SETTINGS.verifyToken)).expect(404);
  });
});
