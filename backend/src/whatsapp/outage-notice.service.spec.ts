import { SendFailure } from './message-sender.js';
import { OutageNoticeService } from './outage-notice.service.js';
import { SendReplyService } from './send-reply.service.js';
import { OWNER_PHONE, SENT_AT } from './webhook-payloads.fixture.js';
import {
  FakeAssistantChat,
  FakeMessageSender,
  FakeWhatsappLog,
  FakeWhatsappMessages,
  WHATSAPP_TEST_SETTINGS,
} from './whatsapp-fakes.fixture.js';

const HOUR = 60 * 60 * 1000;
const NOW = new Date(SENT_AT.getTime() + 60_000);
const OUTAGE = 'Fiquei fora do ar. Pergunte de novo, por favor.';

type Options = {
  disabled?: boolean;
  problem?: string;
  outcomes?: (Error | null)[];
};

function setup({ disabled, problem, outcomes }: Options = {}) {
  const chat = new FakeAssistantChat();
  const messages = new FakeWhatsappMessages();
  const sender = new FakeMessageSender(outcomes);
  const log = new FakeWhatsappLog();
  let at = NOW;
  const now = () => at;
  const replies = new SendReplyService(
    sender,
    messages,
    now,
    'America/Sao_Paulo',
    log.write,
    () => Promise.resolve(),
  );
  const outage = new OutageNoticeService(
    disabled ? null : WHATSAPP_TEST_SETTINGS,
    problem ?? null,
    chat,
    messages,
    replies,
    now,
    log.write,
  );
  const seed = (fields: Partial<{ userId: number; sentCount: number }> = {}) =>
    messages.seed({
      metaId: `wamid.${messages.rows.length + 1}`,
      userId: 1,
      phone: OWNER_PHONE,
      sentAt: SENT_AT,
      receivedAt: SENT_AT,
      ...fields,
    });
  const boot = async () => {
    await outage.onApplicationBootstrap();
    await new Promise((resolve) => setImmediate(resolve));
  };
  const advance = (ms: number) => {
    at = new Date(at.getTime() + ms);
  };
  return { chat, messages, sender, log, outage, seed, boot, advance };
}

describe('OutageNoticeService: subida', () => {
  it('o que ficou sem resposta vira FAILED e cada usuário recebe um aviso', async () => {
    const { chat, sender, seed, boot } = setup();
    const rows = [seed(), seed(), seed({ userId: 2 })];

    await boot();

    expect(rows.map((row) => row.status)).toEqual([
      'FAILED',
      'FAILED',
      'FAILED',
    ]);
    expect(sender.sent.map((message) => message.body)).toEqual([
      OUTAGE,
      OUTAGE,
    ]);
    expect(chat.recovered).toBe(1);
  });

  it('mensagem que já tinha recebido alguma parte não gera aviso', async () => {
    const { sender, seed, boot } = setup();
    seed({ sentCount: 1 });

    await boot();

    expect(sender.sent).toEqual([]);
  });

  it('o assistente é destravado antes do primeiro aviso', async () => {
    const { chat, sender, seed, boot } = setup();
    seed();
    const recoveredAtSend: number[] = [];
    sender.onSend = () => recoveredAtSend.push(chat.recovered);

    await boot();

    expect(recoveredAtSend).toEqual([1]);
  });

  it('a subida não espera o envio terminar', async () => {
    const { outage, sender, seed } = setup();
    seed();
    sender.sendText = () => new Promise(() => undefined);

    await expect(outage.onApplicationBootstrap()).resolves.toBeUndefined();
  });

  it('banco fora ou aviso recusado não derrubam a subida', async () => {
    const down = setup();
    down.chat.recover = () => Promise.reject(new TypeError('banco fora'));
    await down.boot();
    expect(down.log.entries).toEqual([
      { event: 'whatsapp_startup_failed', error: 'TypeError' },
    ]);

    const refused = setup({
      outcomes: [new SendFailure('final', 'meta_131047', true)],
    });
    refused.seed();
    await refused.boot();
    expect(refused.log.entries).toEqual([
      { event: 'whatsapp_answer_failed', messageId: 1, error: 'meta_131047' },
    ]);
  });

  it('desligado: destrava o assistente e apaga as velhas, sem tocar no resto', async () => {
    const { chat, messages, sender, seed, boot } = setup({ disabled: true });
    const pending = seed();
    const old = seed();
    old.receivedAt = new Date(NOW.getTime() - 91 * 24 * HOUR);

    await boot();

    expect(chat.recovered).toBe(1);
    expect(messages.rows).toEqual([pending]);
    expect(pending.status).toBe('RECEIVED');
    expect(sender.sent).toEqual([]);
  });

  it('variável errada: uma linha dizendo o que falta', async () => {
    const problem = 'faltam WHATSAPP_APP_SECRET';
    const { log, boot } = setup({ disabled: true, problem });

    await boot();

    expect(log.entries).toEqual([{ event: 'whatsapp_disabled', problem }]);
  });
});

describe('OutageNoticeService.notify', () => {
  it('no máximo um aviso por hora para cada usuário', async () => {
    const { outage, sender, seed, advance } = setup();

    await outage.notify(seed());
    await outage.notify(seed());
    expect(sender.sent).toHaveLength(1);

    advance(HOUR + 1);
    await outage.notify(seed());
    expect(sender.sent).toHaveLength(2);
  });
});
