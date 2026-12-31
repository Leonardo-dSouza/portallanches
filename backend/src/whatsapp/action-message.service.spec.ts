import type {
  ActionReply,
  BotActions,
  ChatMoment,
  MenuQuestion,
} from '../bot-actions/bot-actions.api.js';
import type { SessionUser } from '../auth/session-user.js';
import { ActionMessageService } from './action-message.service.js';
import { AnswerMessageService } from './answer-message.service.js';
import { InvoiceMessageService } from './invoice-message.service.js';
import { OutageNoticeService } from './outage-notice.service.js';
import type { ReceivedMessage } from './receive-webhook.service.js';
import { SendReplyService } from './send-reply.service.js';
import { UserQueue } from './user-queue.js';
import { OWNER_PHONE, SENT_AT } from './webhook-payloads.fixture.js';
import {
  DONO,
  FakeAssistantChat,
  FakeInvoiceChat,
  FakeMediaSource,
  FakeMessageSender,
  FakeWhatsappLog,
  FakeWhatsappMessages,
  WHATSAPP_TEST_SETTINGS,
} from './whatsapp-fakes.fixture.js';

const NOW = new Date(SENT_AT.getTime() + 2000);
const SUMMARY: ActionReply = {
  text: 'Novo gasto, ainda não gravado',
  buttons: [{ id: 'acao:confirmar:1:1', title: 'Confirmar' }],
  list: null,
};
const LIST: ActionReply = {
  text: 'Qual item é?',
  buttons: [],
  list: {
    button: 'Escolher',
    sections: [{ rows: [{ id: 'acao:item:1:1:2', title: 'Gelo' }] }],
  },
};
const OVER = 'Acabaram as mensagens grátis deste mês.';

/** Lançamentos de mentira: responde o combinado e guarda o que recebeu. */
class FakeBotActions implements BotActions {
  reply: ActionReply | null = null;
  asked: MenuQuestion | null = null;
  readonly texts: string[] = [];
  readonly pressed: string[] = [];
  readonly moments: ChatMoment[] = [];
  lookedAway = 0;
  invoicesShown = 0;

  invoiceShown(): void {
    this.invoicesShown += 1;
  }

  async lookAway(): Promise<void> {
    this.lookedAway += 1;
  }

  async text(_user: SessionUser, text: string, moment: ChatMoment) {
    this.texts.push(text);
    this.moments.push(moment);
    return this.reply;
  }

  async button(_user: SessionUser, id: string, moment: ChatMoment) {
    this.pressed.push(id);
    this.moments.push(moment);
    return this.asked ?? SUMMARY;
  }
}

/** Fila que o teste consegue esperar. */
class InstantQueue extends UserQueue {
  last: Promise<void> = Promise.resolve();
  override add(_userId: number, job: () => Promise<void>): void {
    this.last = job();
  }
}

function setup(sentBefore = 0) {
  const chat = new FakeAssistantChat();
  const messages = new FakeWhatsappMessages();
  const sender = new FakeMessageSender();
  const log = new FakeWhatsappLog();
  const queue = new InstantQueue();
  const actions = new FakeBotActions();
  const invoices = new FakeInvoiceChat();
  let now = NOW;
  const clock = () => now;
  const replies = new SendReplyService(
    sender,
    messages,
    clock,
    'America/Sao_Paulo',
    log.write,
    () => Promise.resolve(),
  );
  const media = new FakeMediaSource(new Uint8Array([0xff]));
  const service = new AnswerMessageService(
    chat,
    new InvoiceMessageService(invoices, media, replies, log.write),
    messages,
    sender,
    replies,
    new OutageNoticeService(
      WHATSAPP_TEST_SETTINGS,
      null,
      chat,
      messages,
      replies,
      clock,
      log.write,
    ),
    queue,
    clock,
    log.write,
    new ActionMessageService(actions, invoices, replies),
  );
  const seeded = {
    userId: DONO.id,
    phone: OWNER_PHONE,
    sentAt: SENT_AT,
    receivedAt: NOW,
  };
  messages.seed({ ...seeded, metaId: 'wamid.0', sentCount: sentBefore });
  const receive = async (fields: Partial<ReceivedMessage>) => {
    const metaId = `wamid.${messages.rows.length}`;
    const row = messages.seed({ ...seeded, metaId, receivedAt: now });
    service.accept({
      id: row.id,
      user: DONO,
      phone: OWNER_PHONE,
      metaId,
      sentAt: now,
      text: null,
      imageId: null,
      buttonId: null,
      ...fields,
    });
    await queue.last;
    return row;
  };
  const moveTo = (date: Date) => {
    now = date;
  };
  return { actions, chat, invoices, sender, receive, moveTo };
}

describe('mensagem de lançamento', () => {
  it('texto do lançamento: responde com os botões, sem nota nem IA', async () => {
    const { actions, chat, invoices, sender, receive } = setup();
    actions.reply = SUMMARY;
    const row = await receive({ text: 'gasto gelo 20' });
    expect(sender.sent).toEqual([
      { to: OWNER_PHONE, body: SUMMARY.text, buttons: SUMMARY.buttons },
    ]);
    expect(row).toMatchObject({ status: 'ANSWERED', sentCount: 1 });
    expect(invoices.texts).toEqual([]);
    expect(chat.asked).toEqual([]);
  });

  it('lista sai como lista e conta na cota', async () => {
    const { actions, sender, receive } = setup();
    actions.reply = LIST;
    const row = await receive({ text: 'gasto pão 35' });
    expect(sender.sent[0]).toEqual({
      to: OWNER_PHONE,
      body: LIST.text,
      list: LIST.list,
    });
    expect(row.sentCount).toBe(1);
  });

  it('texto que não é daqui segue para a nota', async () => {
    const { actions, invoices, sender, receive } = setup();
    invoices.replies = [{ text: 'Resumo da nota', buttons: [] }];
    await receive({ text: 'fora 4' });
    expect(actions.texts).toEqual(['fora 4']);
    expect(actions.invoicesShown).toBe(1);
    expect(sender.sent[0].body).toBe('Resumo da nota');
  });

  it('cada botão vai para a sua conversa; foto é sempre nota', async () => {
    const { actions, invoices, receive } = setup();
    const note = { text: 'nota', buttons: [] };
    invoices.replies = [note, note];
    await receive({ buttonId: 'acao:confirmar:1:1' });
    await receive({ buttonId: 'nota:confirmar:1:1' });
    await receive({ imageId: '100' });
    expect(actions.pressed).toEqual(['acao:confirmar:1:1']);
    expect(invoices.pressed).toEqual(['nota:confirmar:1:1']);
    expect(invoices.photos).toHaveLength(1);
    // A nota e a foto desarmam o "sim" do resumo de gasto.
    expect(actions.lookedAway).toBe(2);
  });

  it('consulta do menu vai ao assistente como se fosse digitada', async () => {
    const { actions, chat, receive } = setup();
    actions.asked = { question: 'Quanto vendi hoje?' };
    chat.replies = [{ kind: 'notice', text: 'R$ 100,00' }];
    await receive({ buttonId: 'acao:menu:0:0:vendas' });
    expect(chat.asked).toEqual(['Quanto vendi hoje?']);
  });

  it('resumo comprido: o texto, e os botões numa mensagem curta', async () => {
    const { actions, sender, receive } = setup();
    actions.reply = { ...SUMMARY, text: 'x'.repeat(1100) };
    await receive({ text: 'gasto gelo 20' });
    expect(sender.sent).toMatchObject([
      { body: 'x'.repeat(1100) },
      { body: 'O que você quer fazer?', buttons: SUMMARY.buttons },
    ]);
  });
});

describe('freio da cota', () => {
  it.each([
    [899, false],
    [900, true],
    [979, true],
  ])('com %i enviadas, economiza: %s', async (sent, sparing) => {
    const { actions, invoices, receive } = setup(sent);
    invoices.open = 1;
    await receive({ buttonId: 'acao:confirmar:1:1' });
    expect(actions.moments).toEqual([
      { openInvoices: 1, invoiceAskedUntil: null, sparing },
    ]);
  });

  it('com 980, nem o Confirmar é processado; cada pessoa é avisada uma vez', async () => {
    const { actions, chat, sender, receive } = setup(980);
    const row = await receive({ buttonId: 'acao:confirmar:1:1' });
    await receive({ text: 'quanto vendi?' });
    await receive({ text: 'oi', user: { ...DONO, id: DONO.id + 1 } });
    expect(actions.pressed).toEqual([]);
    expect(chat.asked).toEqual([]);
    expect(sender.sent.map(({ body }) => body)).toEqual([
      expect.stringContaining(OVER),
      expect.stringContaining(OVER),
    ]);
    expect(row).toMatchObject({ status: 'FAILED', sentCount: 1 });
  });

  it('na virada do mês, volta a responder', async () => {
    const { actions, moveTo, receive } = setup(980);
    await receive({ text: 'oi' });
    const nextMonth = new Date(NOW);
    nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
    moveTo(nextMonth);
    actions.reply = SUMMARY;
    await receive({ text: 'gasto gelo 20' });
    expect(actions.texts).toEqual(['gasto gelo 20']);
  });
});
