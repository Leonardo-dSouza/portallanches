import type { ChatAnswer, ChatMenuEntry } from '../assistant/assistant.api.js';
import { AnswerMessageService } from './answer-message.service.js';
import { SendFailure } from './message-sender.js';
import { OutageNoticeService } from './outage-notice.service.js';
import { SendReplyService } from './send-reply.service.js';
import { UserQueue } from './user-queue.js';
import { OWNER_PHONE, SENT_AT } from './webhook-payloads.fixture.js';
import {
  DONO,
  FakeAssistantChat,
  FakeMessageSender,
  FakeWhatsappLog,
  FakeWhatsappMessages,
  WHATSAPP_TEST_SETTINGS,
} from './whatsapp-fakes.fixture.js';

const HOUR = 60 * 60 * 1000;
const NOW = new Date(SENT_AT.getTime() + 2000);
const OTHER_PHONE = '5511900000002';
const ONLY_TEXT = 'Por enquanto só respondo perguntas em texto.';
const OUTAGE = 'Fiquei fora do ar. Pergunte de novo, por favor.';
const FAILED_TEXT =
  'Não consegui responder agora. Tente de novo daqui a pouco.';

const entry = (label: string): ChatMenuEntry => ({
  label,
  cardIndex: 0,
  optionId: label,
});
const MENU = [entry('Semana'), entry('Dezembro'), entry('Novembro')];
const answer = (messageId: number, menu: ChatMenuEntry[]): ChatAnswer => ({
  kind: 'answer',
  messageId,
  sentence: `Resposta ${messageId}.`,
  cardTexts: ['Vendas'],
  unverified: [],
  menu,
});

/** Fila que o teste consegue esperar. */
class AwaitableQueue extends UserQueue {
  readonly jobs: Promise<void>[] = [];
  override add(userId: number, job: () => Promise<void>): void {
    this.jobs.push(
      new Promise((resolve) => {
        super.add(userId, () => job().finally(resolve));
      }),
    );
  }
}

function setup(outcomes: (Error | null)[] = []) {
  const chat = new FakeAssistantChat();
  const messages = new FakeWhatsappMessages();
  const sender = new FakeMessageSender(outcomes);
  const log = new FakeWhatsappLog();
  const queue = new AwaitableQueue();
  const now = () => NOW;
  const replies = new SendReplyService(
    sender,
    messages,
    now,
    'America/Sao_Paulo',
    log.write,
    () => Promise.resolve(),
  );
  const outage = new OutageNoticeService(
    WHATSAPP_TEST_SETTINGS,
    null,
    chat,
    messages,
    replies,
    now,
    log.write,
  );
  const service = new AnswerMessageService(
    chat,
    messages,
    sender,
    replies,
    outage,
    queue,
    now,
    log.write,
  );
  const receive = async (
    text: string | null,
    fields: { phone?: string; sentAt?: Date } = {},
  ) => {
    const { phone = OWNER_PHONE, sentAt = SENT_AT } = fields;
    const metaId = `wamid.${messages.rows.length + 1}`;
    const { id: userId } = DONO;
    const receivedAt = NOW;
    const row = messages.seed({ metaId, userId, phone, sentAt, receivedAt });
    service.accept({ id: row.id, user: DONO, phone, metaId, sentAt, text });
    await Promise.all(queue.jobs);
    return row;
  };
  const texts = () => sender.sent.map((message) => message.body);
  return { chat, messages, sender, log, receive, texts };
}

describe('AnswerMessageService: pergunta', () => {
  it('mostra "digitando", responde e fecha a linha com a resposta ligada', async () => {
    const { chat, sender, receive, texts } = setup();
    chat.replies = [answer(42, MENU)];

    const row = await receive('quanto vendi?');

    expect(chat.asked).toEqual(['quanto vendi?']);
    expect(sender.typing).toEqual(['wamid.1']);
    expect(sender.sent[0].to).toBe(OWNER_PHONE);
    expect(texts()[0]).toContain('Resposta 42.');
    expect(row).toMatchObject({
      status: 'ANSWERED',
      answerMessageId: 42,
      finishedAt: NOW,
    });
  });

  it('"digitando" falhou: a resposta sai do mesmo jeito', async () => {
    const { sender, receive, texts } = setup();
    sender.typingFailure = new SendFailure('final', 'meta_100', true);

    const row = await receive('quanto vendi?');

    expect(texts()).toHaveLength(1);
    expect(row.status).toBe('ANSWERED');
  });

  it('foto ou áudio: diz que só lê texto, sem chamar a IA', async () => {
    const { chat, receive, texts } = setup();

    const row = await receive(null);

    expect(chat.asked).toEqual([]);
    expect(texts()).toEqual([ONLY_TEXT]);
    expect(row.status).toBe('ANSWERED');
  });

  it('aviso do assistente vai como está, e o menu anterior continua valendo', async () => {
    const { chat, receive, texts } = setup();
    chat.replies = [answer(42, MENU), { kind: 'notice', text: 'Ocupado.' }];

    await receive('quanto vendi?');
    const row = await receive('e ontem?');
    await receive('2');

    expect(texts()[1]).toBe('Ocupado.');
    expect(row).toMatchObject({ status: 'ANSWERED', answerMessageId: null });
    expect(chat.chosen).toEqual([{ answerId: 42, entry: MENU[1] }]);
  });
});

describe('AnswerMessageService: número do menu', () => {
  async function withMenu(menu = MENU) {
    const context = setup();
    context.chat.replies = [answer(42, menu)];
    await context.receive('quanto vendi?');
    context.chat.asked.length = 0;
    return context;
  }

  it.each(['3', '3.', ' 3 ', '3)'])('"%s" escolhe a 3ª opção', async (text) => {
    const { chat, receive } = await withMenu();

    await receive(text);

    expect(chat.asked).toEqual([]);
    expect(chat.chosen).toEqual([{ answerId: 42, entry: MENU[2] }]);
  });

  it.each(['9', '0', '999'])('"%s" fora do menu: diz a faixa', async (text) => {
    const { chat, receive, texts } = await withMenu();

    const row = await receive(text);

    expect(chat.asked).toEqual([]);
    expect(chat.chosen).toEqual([]);
    expect(texts()[1]).toBe('Escolha de 1 a 3, ou faça outra pergunta.');
    expect(row.status).toBe('ANSWERED');
  });

  it('número sem menu antes é pergunta', async () => {
    const first = setup();
    await first.receive('3');
    expect(first.chat.asked).toEqual(['3']);

    const { chat, receive } = await withMenu([]);
    await receive('3');
    expect(chat.asked).toEqual(['3']);
  });

  it('dois celulares no mesmo login: cada um usa o menu do próprio', async () => {
    const { chat, receive } = setup();
    const otherMenu = [entry('Fiado'), entry('Estoque')];
    chat.replies = [answer(42, MENU), answer(43, otherMenu)];
    await receive('quanto vendi?');
    await receive('fiado?', { phone: OTHER_PHONE });

    await receive('2');
    await receive('2', { phone: OTHER_PHONE });

    expect(chat.chosen).toEqual([
      { answerId: 42, entry: MENU[1] },
      { answerId: 43, entry: otherMenu[1] },
    ]);
  });

  it('resposta apagada na aba: consulta antiga, sem chamar a IA', async () => {
    const { chat, receive, texts } = await withMenu();
    chat.menus.clear();

    await receive('2');

    expect(chat.asked).toEqual([]);
    expect(texts()[1]).toBe('Consulta antiga: pergunte de novo.');
  });

  it('um refino feito na aba não troca o menu do celular', async () => {
    const { chat, receive } = await withMenu();
    chat.menus.set(99, [entry('Da aba 1'), entry('Da aba 2')]);

    await receive('2');

    expect(chat.chosen).toEqual([{ answerId: 42, entry: MENU[1] }]);
  });
});

describe('AnswerMessageService: atraso e falha', () => {
  const ago = (ms: number) => ({ sentAt: new Date(NOW.getTime() - ms) });

  it('atrasadas mais de 1 h: nenhuma pergunta velha, um aviso só', async () => {
    const { chat, receive, texts } = setup();
    const late = ago(HOUR + 60_000);

    const rows = await Promise.all(
      ['a', 'b', 'c', 'd', 'e'].map((text) => receive(text, late)),
    );

    expect(chat.asked).toEqual([]);
    expect(texts()).toEqual([OUTAGE]);
    expect(rows.every((row) => row.status === 'FAILED')).toBe(true);
  });

  it('mais de 24 h: a Meta recusaria a resposta, então nem tenta', async () => {
    const { receive, texts } = setup();

    const row = await receive('a', ago(25 * HOUR));

    expect(texts()).toEqual([]);
    expect(row.status).toBe('FAILED');
  });

  it('erro inesperado antes de enviar: avisa, fecha FAILED e loga só o nome', async () => {
    const { chat, receive, texts, log } = setup();
    chat.failure = new TypeError(`segredo de ${OWNER_PHONE}`);

    const row = await receive('quanto vendi?');

    expect(texts()).toEqual([FAILED_TEXT]);
    expect(row.status).toBe('FAILED');
    expect(log.entries).toEqual([
      { event: 'whatsapp_answer_failed', messageId: 1, error: 'TypeError' },
    ]);
  });

  it('envio recusado: FAILED com o código, sem texto extra', async () => {
    const refused = new SendFailure('final', 'meta_131047', true);
    const { receive, sender, log } = setup([refused]);

    const row = await receive('quanto vendi?');

    expect(sender.attempts).toBe(1);
    expect(row.status).toBe('FAILED');
    expect(log.entries).toEqual([
      { event: 'whatsapp_answer_failed', messageId: 1, error: 'meta_131047' },
    ]);
  });

  it('ao fechar cada mensagem, apaga as de mais de 90 dias', async () => {
    const { messages, receive } = setup();
    const old = new Date(NOW.getTime() - 91 * 24 * HOUR);
    messages.seed({
      metaId: 'wamid.VELHA',
      userId: 1,
      phone: OWNER_PHONE,
      sentAt: old,
      receivedAt: old,
      status: 'ANSWERED',
    });

    await receive('quanto vendi?');

    expect(messages.rows.map((row) => row.metaId)).toEqual(['wamid.2']);
  });

  it('banco fora ao fechar: só loga, e a fila segue', async () => {
    const { messages, receive, log, texts } = setup();
    const finish = messages.finish.bind(messages);
    messages.finish = () => Promise.reject(new TypeError('x'));
    await receive('a');
    messages.finish = finish;

    const row = await receive('b');

    expect(texts()).toHaveLength(2);
    expect(row.status).toBe('ANSWERED');
    expect(log.entries).toMatchObject([{ error: 'TypeError' }]);
  });
});
