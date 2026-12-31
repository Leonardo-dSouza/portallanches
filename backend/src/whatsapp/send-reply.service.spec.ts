import type { ChatAnswer } from '../assistant/assistant.api.js';
import { SendFailure } from './message-sender.js';
import { SendReplyService } from './send-reply.service.js';
import { OWNER_PHONE, SENT_AT } from './webhook-payloads.fixture.js';
import {
  FakeMessageSender,
  FakeWhatsappLog,
  FakeWhatsappMessages,
} from './whatsapp-fakes.fixture.js';

const NOW = new Date(SENT_AT.getTime() + 2000);
const ANSWER: ChatAnswer = {
  kind: 'answer',
  messageId: 42,
  sentence: 'Vendeu bem.',
  cardTexts: ['Vendas'],
  unverified: [],
  menu: [{ label: 'Dezembro', cardIndex: 0, optionId: 'mes-2026-12' }],
};
const LONG: ChatAnswer = {
  ...ANSWER,
  cardTexts: ['linha da tabela\n'.repeat(1500)],
};
const TEMPORARY = new SendFailure('temporary', 'meta_131056', true);
const REFUSED = new SendFailure('final', 'meta_131047', true);
const TIMEOUT = new SendFailure('final', 'TimeoutError', false);
const TOKEN = new SendFailure('token', 'meta_190', true);

function setup(outcomes: (SendFailure | null)[] = [], sentBefore = 0) {
  const messages = new FakeWhatsappMessages();
  const row = {
    metaId: 'wamid.UM',
    userId: 1,
    phone: OWNER_PHONE,
    sentAt: SENT_AT,
    receivedAt: NOW,
  };
  messages.seed({ ...row, metaId: 'wamid.ANTES', sentCount: sentBefore });
  const target = messages.seed(row);
  const sender = new FakeMessageSender(outcomes);
  const log = new FakeWhatsappLog();
  const waits: number[] = [];
  const replies = new SendReplyService(
    sender,
    messages,
    () => NOW,
    'America/Sao_Paulo',
    log.write,
    (ms) => {
      waits.push(ms);
      return Promise.resolve();
    },
  );
  return { messages, target, sender, log, waits, replies };
}

describe('SendReplyService', () => {
  it('três partes em ordem, contadas uma a uma, com a resposta ligada', async () => {
    const { replies, sender, target } = setup();

    await replies.sendAnswer(target, LONG);

    expect(sender.sent).toHaveLength(3);
    expect(sender.sent[0].body.startsWith('Vendeu bem.')).toBe(true);
    expect(sender.sent[2].body.endsWith('1. Dezembro')).toBe(true);
    expect(target).toMatchObject({ sentCount: 3, answerMessageId: 42 });
  });

  it('a segunda falhou de vez: a terceira não sai e o menu não vale', async () => {
    const { replies, sender, target } = setup([null, REFUSED]);

    await expect(replies.sendAnswer(target, LONG)).rejects.toBe(REFUSED);

    expect(sender.attempts).toBe(2);
    expect(target).toMatchObject({ sentCount: 1, answerMessageId: null });
  });

  it('erro passageiro: espera 5 s e tenta mais uma vez só', async () => {
    const recovered = setup([TEMPORARY]);
    await recovered.replies.sendNotice(recovered.target, 'oi');
    expect(recovered.waits).toEqual([5000]);
    expect(recovered.target.sentCount).toBe(1);

    const failed = setup([TEMPORARY, TEMPORARY]);
    await expect(failed.replies.sendNotice(failed.target, 'oi')).rejects.toBe(
      TEMPORARY,
    );
    expect(failed.sender.attempts).toBe(2);
  });

  it('a resposta é ligada antes da última parte: o "2" pode chegar antes do fim do envio', async () => {
    const { replies, sender, target } = setup();
    const linked: (number | null)[] = [];
    sender.onSend = () => linked.push(target.answerMessageId);

    await replies.sendAnswer(target, LONG);

    expect(linked).toEqual([null, null, 42]);
  });

  it('recusa certa desfaz a ligação; tempo esgotado mantém e não repete', async () => {
    const refused = setup([REFUSED]);
    await expect(
      refused.replies.sendAnswer(refused.target, ANSWER),
    ).rejects.toBe(REFUSED);
    expect(refused.target.answerMessageId).toBeNull();

    const unknown = setup([TIMEOUT]);
    await expect(
      unknown.replies.sendAnswer(unknown.target, ANSWER),
    ).rejects.toBe(TIMEOUT);
    expect(unknown.sender.attempts).toBe(1);
    expect(unknown.target.answerMessageId).toBe(42);
  });

  it('token recusado ganha linha própria no log, sem telefone', async () => {
    const { replies, target, log } = setup([TOKEN]);

    await expect(replies.sendNotice(target, 'oi')).rejects.toBe(TOKEN);

    expect(log.entries).toEqual([
      { event: 'whatsapp_token_rejected', messageId: target.id },
    ]);
  });

  it('ao passar de 800 no mês avisa na própria mensagem, uma vez só', async () => {
    const { replies, target, sender } = setup([], 800);

    await replies.sendAnswer(target, ANSWER);
    await replies.sendAnswer(target, ANSWER);

    const warned = sender.sent.map(({ body }) => body.includes('Aviso:'));
    expect(warned).toEqual([true, false]);
  });

  it('o aviso das 800 também cabe num texto fixo', async () => {
    const { replies, target, sender } = setup([], 800);

    await replies.sendNotice(target, 'Só texto.');

    expect(sender.sent[0].body).toMatch(/^Só texto\.\n\nAviso: /);
  });
});

describe('SendReplyService: nota', () => {
  const BUTTONS = [{ id: 'nota:confirmar:1:1', title: 'Confirmar' }];

  it('resumo curto: uma mensagem com os botões, sem mexer no menu', async () => {
    const { replies, sender, target } = setup();

    await replies.sendInvoice(target, { text: 'Nota', buttons: BUTTONS });

    expect(sender.sent).toEqual([
      { to: OWNER_PHONE, body: 'Nota', buttons: BUTTONS },
    ]);
    expect(target).toMatchObject({ sentCount: 1, answerMessageId: null });
  });

  it('resumo longo: texto antes, botões numa mensagem curta', async () => {
    const { replies, sender, target } = setup();
    const text = 'item da nota\n'.repeat(100).trimEnd();

    await replies.sendInvoice(target, { text, buttons: BUTTONS });

    expect(sender.sent).toEqual([
      { to: OWNER_PHONE, body: text },
      { to: OWNER_PHONE, body: 'Confirma a nota?', buttons: BUTTONS },
    ]);
    expect(target.sentCount).toBe(2);
  });

  it('a lista vai antes, e o texto com os botões depois; as duas contam', async () => {
    const { replies, sender, target } = setup([], 799);
    const reply = { note: 'Lista', text: 'Total', buttons: BUTTONS };
    await replies.sendInvoice(target, reply);
    expect(sender.sent).toEqual([
      { to: OWNER_PHONE, body: 'Lista' },
      {
        to: OWNER_PHONE,
        body: expect.stringMatching(/^Total\n\nAviso: /),
        buttons: BUTTONS,
      },
    ]);
    expect(target.sentCount).toBe(2);
  });

  it('lista que não saiu: os botões também não vão', async () => {
    const failure = new SendFailure('final', 'meta_131047', true);
    const { replies, sender, target } = setup([failure]);
    const reply = { note: 'Lista', text: 'Total', buttons: BUTTONS };
    await expect(replies.sendInvoice(target, reply)).rejects.toBe(failure);
    expect(sender.sent).toEqual([]);
  });

  it('pergunta com lista: uma mensagem só, com o aviso da cota dentro', async () => {
    const { replies, sender, target } = setup([], 800);
    const list = {
      button: 'Escolher insumo',
      sections: [{ rows: [{ id: 'nota:insumo:1:2:31', title: 'Gelo' }] }],
    };
    const reply = { text: 'Qual é o insumo?', buttons: [], list };
    await replies.sendInvoice(target, reply);
    expect(sender.sent).toEqual([
      {
        to: OWNER_PHONE,
        body: expect.stringMatching(/^Qual é o insumo\?\n\nAviso: /),
        list,
      },
    ]);
    expect(target.sentCount).toBe(1);
  });

  it('sem botões: só texto', async () => {
    const { replies, sender, target } = setup();
    await replies.sendInvoice(target, { text: 'Gravado.', buttons: [] });
    expect(sender.sent).toEqual([{ to: OWNER_PHONE, body: 'Gravado.' }]);
  });

  it('erro passageiro nos botões também repete', async () => {
    const { replies, sender, target, waits } = setup([TEMPORARY]);
    await replies.sendInvoice(target, { text: 'Nota', buttons: BUTTONS });
    expect(waits).toEqual([5000]);
    expect(sender.sent).toHaveLength(1);
  });

  it('o aviso das 800 vai junto', async () => {
    const { replies, sender, target } = setup([], 800);
    await replies.sendInvoice(target, { text: 'Nota', buttons: BUTTONS });
    expect(sender.sent[0].body).toMatch(/^Nota\n\nAviso: /);
  });
});
