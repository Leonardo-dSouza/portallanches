import { SendFailure } from '../message-sender.js';
import {
  FakeWhatsappLog,
  WHATSAPP_TEST_SETTINGS,
} from '../whatsapp-fakes.fixture.js';
import type { WhatsappSettings } from '../whatsapp-settings.js';
import {
  MetaMessageSender,
  type MetaFetch,
  type MetaFetchInit,
} from './meta-message-sender.js';

const PHONE = '5511900000001';
const TEXT = 'Você vendeu R$ 100,00.';

type FakeReply = { status: number; body: string } | { error: Error };

/** Meta de mentira: guarda o pedido e devolve a resposta combinada. */
class FakeMetaHttp {
  readonly calls: { url: string; init: MetaFetchInit }[] = [];

  constructor(private readonly reply: FakeReply) {}

  readonly fetch: MetaFetch = (url, init) => {
    this.calls.push({ url, init });
    if ('error' in this.reply) return Promise.reject(this.reply.error);
    const { status, body } = this.reply;
    const ok = status < 300;
    return Promise.resolve({ ok, status, text: () => Promise.resolve(body) });
  };
}

const OK: FakeReply = { status: 200, body: '{"messages":[{"id":"wamid.X"}]}' };
const metaError = (code: number, status = 400): FakeReply => ({
  status,
  body: JSON.stringify({ error: { code, message: `para ${PHONE}` } }),
});
const networkError = (code: string): FakeReply => ({
  error: new TypeError('fetch failed', { cause: { code } }),
});

function setup(
  reply: FakeReply,
  settings: WhatsappSettings | null = WHATSAPP_TEST_SETTINGS,
) {
  const http = new FakeMetaHttp(reply);
  const log = new FakeWhatsappLog();
  return {
    http,
    log,
    sender: new MetaMessageSender(settings, http.fetch, log.write),
  };
}

async function failureOf(reply: FakeReply): Promise<SendFailure> {
  const caught: unknown = await setup(reply)
    .sender.sendText(PHONE, TEXT)
    .catch((error: unknown) => error);
  if (caught instanceof SendFailure) return caught;
  throw new Error(`esperado SendFailure, veio ${String(caught)}`);
}

describe('MetaMessageSender', () => {
  it('manda o texto no formato da API, sem prévia de link', async () => {
    const { http, sender } = setup(OK);

    await sender.sendText(PHONE, TEXT);

    const [{ url, init }] = http.calls;
    expect(url).toBe('https://graph.facebook.com/v25.0/100200/messages');
    expect(init).toMatchObject({
      method: 'POST',
      redirect: 'error',
      headers: {
        Authorization: 'Bearer segredo-x',
        'Content-Type': 'application/json',
      },
    });
    expect(JSON.parse(init.body)).toEqual({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: PHONE,
      type: 'text',
      text: { preview_url: false, body: TEXT },
    });
  });

  it('manda os botões no formato da API', async () => {
    const { http, sender } = setup(OK);

    await sender.sendButtons(PHONE, TEXT, [
      { id: 'nota:confirmar:1:1', title: 'Confirmar' },
    ]);

    expect(JSON.parse(http.calls[0].init.body)).toEqual({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: PHONE,
      type: 'interactive',
      interactive: {
        type: 'button',
        body: { text: TEXT },
        action: {
          buttons: [
            {
              type: 'reply',
              reply: { id: 'nota:confirmar:1:1', title: 'Confirmar' },
            },
          ],
        },
      },
    });
  });

  it('manda a lista no formato da API', async () => {
    const { http, sender } = setup(OK);
    const sections = [{ title: 'Tipos', rows: [{ id: 'a', title: 'Gás' }] }];

    await sender.sendList(PHONE, TEXT, { button: 'Escolher', sections });

    expect(JSON.parse(http.calls[0].init.body)).toEqual({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: PHONE,
      type: 'interactive',
      interactive: {
        type: 'list',
        body: { text: TEXT },
        action: { button: 'Escolher', sections },
      },
    });
  });

  it('lista fora do limite da Meta não chega a sair', async () => {
    const { http, sender } = setup(OK);

    await expect(
      sender.sendList(PHONE, TEXT, { button: 'Escolher', sections: [] }),
    ).rejects.toThrow('0 linhas');
    expect(http.calls).toEqual([]);
  });

  it('mostra "digitando" e marca como lida', async () => {
    const { http, sender } = setup(OK);

    await sender.showTyping('wamid.UM');

    expect(JSON.parse(http.calls[0].init.body)).toEqual({
      messaging_product: 'whatsapp',
      status: 'read',
      message_id: 'wamid.UM',
      typing_indicator: { type: 'text' },
    });
  });

  it.each([130429, 131016, 131056])(
    'código %i da Meta: passageiro, e certo que não saiu',
    async (code) => {
      expect(await failureOf(metaError(code))).toMatchObject({
        cause: 'temporary',
        code: `meta_${code}`,
        undelivered: true,
      });
    },
  );

  it.each([
    'ECONNREFUSED',
    'ENOTFOUND',
    'EAI_AGAIN',
    'ENETUNREACH',
    'EHOSTUNREACH',
    'UND_ERR_CONNECT_TIMEOUT',
  ])('conexão que nem abriu (%s): passageiro', async (code) => {
    expect(await failureOf(networkError(code))).toMatchObject({
      cause: 'temporary',
      code,
      undelivered: true,
    });
  });

  it.each<[string, FakeReply, string]>([
    ['502 sem erro da Meta', { status: 502, body: '<html>' }, 'http_502'],
    ['504 sem erro da Meta', { status: 504, body: '' }, 'http_504'],
    ['conexão que caiu', networkError('UND_ERR_SOCKET'), 'UND_ERR_SOCKET'],
    [
      'tempo esgotado',
      { error: new DOMException('x', 'TimeoutError') },
      'TimeoutError',
    ],
  ])('%s: pode ter saído, então não repete', async (_name, reply, code) => {
    expect(await failureOf(reply)).toMatchObject({
      cause: 'final',
      code,
      undelivered: false,
    });
  });

  it('token vencido ou revogado', async () => {
    const expected = { cause: 'token', undelivered: true };

    expect(await failureOf(metaError(190))).toMatchObject(expected);
    expect(await failureOf({ status: 401, body: '' })).toMatchObject(expected);
  });

  it.each([131031, 131042, 368])(
    'conta com problema (%i): definitivo e linha própria no log',
    async (code) => {
      const { log, sender } = setup(metaError(code));

      await expect(sender.sendText(PHONE, TEXT)).rejects.toMatchObject({
        cause: 'final',
      });
      expect(log.entries).toEqual([
        { event: 'whatsapp_account_problem', code },
      ]);
    },
  );

  it('o erro não leva token, telefone nem texto', async () => {
    const failure = await failureOf(metaError(131047));
    const shown = `${failure.message} ${JSON.stringify(failure)}`;

    expect(failure).toMatchObject({ cause: 'final', code: 'meta_131047' });
    expect(shown).not.toContain('segredo-x');
    expect(shown).not.toContain(PHONE);
    expect(shown).not.toContain('vendeu');
  });

  it('desligado: não chama a Meta', async () => {
    const { http, sender } = setup(OK, null);

    await expect(sender.sendText(PHONE, TEXT)).rejects.toMatchObject({
      code: 'disabled',
    });
    expect(http.calls).toEqual([]);
  });
});
