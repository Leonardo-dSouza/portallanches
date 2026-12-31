import { ServiceUnavailableException } from '@nestjs/common';
import type { SessionUser } from '../auth/session-user.js';
import {
  nfcePageHtml,
  nfcePastedText,
  SAVED_PAGE,
  type FixturePage,
} from '../nfce/nfce-page.fixture.js';
import { GLOSSARY_TEXT } from './domain/command-glossary.js';
import { buildInvoiceChat, SAMPLE_KEY } from './invoice-chat-fakes.fixture.js';

const DONO: SessionUser = { id: 1, name: 'dono', role: 'ADMIN' };
const SOCIA: SessionUser = { id: 7, name: 'socia', role: 'ADMIN' };
const JPEG = new Uint8Array([0xff, 0xd8]);
const SECOND_KEY = '35261011222333000181650010000098761123456789';
const SECOND_PAGE: FixturePage = { ...SAVED_PAGE, number: '9876' };
const NO_OPEN = 'Não há nota aberta. Mande a foto do cupom.';
const CLOSED = 'Essa nota já foi encerrada.';
const quiet = async (): Promise<void> => undefined;

function build() {
  const context = buildInvoiceChat();
  context.pages.serve(SAMPLE_KEY, nfcePageHtml(SAVED_PAGE));
  context.pages.serve(SECOND_KEY, nfcePageHtml(SECOND_PAGE));
  const { chat, qr } = context;
  return {
    ...context,
    photo: (user = DONO) => chat.photo(user, JPEG, quiet),
    secondPhoto: () => {
      qr.key = SECOND_KEY;
      return chat.photo(DONO, JPEG, quiet);
    },
    say: async (text: string, user = DONO) =>
      (await chat.text(user, text, quiet)) ?? { text: 'NULO', buttons: [] },
  };
}

/** Nota aberta e com o tipo já escolhido (2 = Mercado na lista por nome). */
async function readyToConfirm() {
  const context = build();
  await context.photo();
  const summary = await context.say('tipo 2');
  return { ...context, summary };
}

describe('InvoiceChatService: abrir a nota', () => {
  it('foto boa: a lista e, depois, as informações com os três botões', async () => {
    const reply = await build().photo();
    expect(reply.note).toMatch(/^\*Exemplo · 18\/10 · 3 itens\*\n/);
    expect(reply.note).toContain('*Entra no estoque*\n1) ');
    expect(reply.text).toContain('*Total: R$ 1.320,00*');
    expect(reply.text).toContain('Noite: hoje (22/09)');
    expect(reply.buttons).toEqual([
      { id: 'nota:confirmar:1:1', title: 'Confirmar' },
      { id: 'nota:ligar:1:1', title: 'Ligar itens (2)' },
      { id: 'nota:cancelar:1:1', title: 'Cancelar' },
    ]);
  });

  it('foto sem QR Code legível: pede de perto ou o link, sem consultar a SEFAZ', async () => {
    const { photo, qr, pages } = build();
    qr.key = null;
    const reply = await photo();
    expect(reply.text).toMatch(/mais de perto.*link/s);
    expect(reply.buttons).toEqual([]);
    expect(pages.queries).toEqual([]);
  });

  it('nota já lançada: diz o gasto e a noite, sem consultar a SEFAZ', async () => {
    const { photo, say, pages } = await readyToConfirm();
    await say('confirmar');
    const before = pages.queries.length;
    const reply = await photo();
    expect(reply.text).toBe('Essa nota já está no gasto #1 (noite de 22/09)');
    expect(pages.queries).toHaveLength(before);
  });

  it.each([
    ['link', `https://www.nfce.fazenda.sp.gov.br/qrcode?p=${SAMPLE_KEY}|3|1`],
    ['chave', SAMPLE_KEY],
    ['texto colado', nfcePastedText(SAVED_PAGE)],
  ])('%s segue o mesmo caminho da foto', async (_case, text) => {
    const fromPhoto = await build().photo();
    expect(await build().say(text)).toEqual(fromPhoto);
  });

  it('texto colado não consulta a SEFAZ', async () => {
    const { say, pages } = build();
    await say(nfcePastedText(SAVED_PAGE));
    expect(pages.queries).toEqual([]);
  });

  it('pedaço do texto da nota não vira pergunta ao assistente', async () => {
    const text = nfcePastedText(SAVED_PAGE);
    const reply = await build().say(text.slice(text.lastIndexOf('Consumidor')));
    expect(reply.text).toMatch(/selecione tudo/);
  });

  it('SEFAZ esgotada: manda o link e pede para colar', async () => {
    const { photo, pages } = build();
    pages.failWith(new ServiceUnavailableException('fora'));
    const reply = await photo();
    expect(reply.text).toContain(`ConsultaQRCode.aspx?p=${SAMPLE_KEY}%7C3%7C1`);
    expect(reply.text).toContain('Abra, selecione tudo, copie e cole aqui.');
    expect(pages.queries).toHaveLength(4);
  });

  it('nota cancelada pelo mercado: diz o motivo', async () => {
    const { photo, pages } = build();
    const canceled = nfcePageHtml({ ...SAVED_PAGE, status: 'canceled' });
    pages.serve(SAMPLE_KEY, canceled);
    expect((await photo()).text).toMatch(/cancelada pelo mercado/);
  });

  it('a mesma foto de novo mostra a nota aberta, sem abrir outra', async () => {
    const { photo, drafts } = build();
    const first = await photo();
    const again = await photo();
    expect(again.note).toMatch(/^Essa nota já está aberta:\n\n\*Exemplo/);
    expect(again.buttons).toEqual(first.buttons);
    expect(drafts.rows).toHaveLength(1);
  });

  it('mercado que marcou tudo como de fora: explica e não abre', async () => {
    const { photo, secondPhoto, say, repo, drafts } = build();
    await photo();
    await say('tipo 2');
    await say('confirmar');
    repo.invoices[0].outside = new Set([1, 2, 3]);
    const reply = await secondPhoto();
    expect(reply.text).toMatch(/fora da lanchonete.*Caixa/s);
    expect(drafts.rows).toEqual([]);
  });
});

describe('InvoiceChatService: fila', () => {
  it('segunda foto entra na fila, e a primeira continua valendo', async () => {
    const { secondPhoto, say, summary } = await readyToConfirm();
    const reply = await secondPhoto();
    expect(reply).toEqual({
      text: 'Nota de Exemplo lida. Há 2 na fila.',
      buttons: [],
    });
    expect((await say('fora 2')).buttons[0].id).toBe('nota:confirmar:1:3');
    expect(summary.text).toMatch(/^Tipo trocado para Mercado\n/);
  });

  it.each(['confirmar', 'cancelar'])(
    'ao %s, a resposta já traz a próxima',
    async (command) => {
      const { secondPhoto, say } = await readyToConfirm();
      await secondPhoto();
      const reply = await say(command);
      expect(reply.note).toContain('Exemplo · 18/10 · 3 itens');
      expect(reply.note).toMatch(
        /^(Gasto #1 gravado|Nota de Exemplo cancelada)/,
      );
      expect(reply.buttons[0].id).toBe('nota:confirmar:2:1');
    },
  );
});

describe('InvoiceChatService: comando repetido com fila', () => {
  it.each(['cancelar', 'confirmar'])(
    '"%s" escrito duas vezes seguidas não alcança a próxima nota, ainda não vista',
    async (command) => {
      const { secondPhoto, say, drafts, repo } = await readyToConfirm();
      await secondPhoto();
      drafts.rows[1].choices = { ...drafts.rows[1].choices, expenseTypeId: 3 };
      await say(command);
      const saved = repo.records.length;

      const reply = await say(command);

      expect(reply.text).toMatch(/^Esta é a próxima nota/);
      expect(reply.buttons[0].id).toBe('nota:confirmar:2:1');
      expect(repo.records).toHaveLength(saved);
      expect(drafts.rows).toHaveLength(1);
    },
  );

  it('depois de um tempo para ler, o comando vale', async () => {
    const { secondPhoto, say, drafts, time } = await readyToConfirm();
    await secondPhoto();
    await say('cancelar');
    time.now = new Date(time.now.getTime() + 5001);
    await say('cancelar');
    expect(drafts.rows).toEqual([]);
  });
});

describe('InvoiceChatService: correções', () => {
  it('cada correção devolve o que mudou e as informações, sem repetir a lista', async () => {
    const { say } = await readyToConfirm();
    const reply = await say('fora 2');
    expect(reply.text).toMatch(/^Item 2: fora da lanchonete\n\n\*Total: /);
    expect(reply.note).toBeUndefined();
    expect(reply.text).toContain('R$ 1.283,74');
    expect(reply.buttons[0].id).toBe('nota:confirmar:1:3');
  });

  it('item de fora sai do estoque e volta com dentro', async () => {
    const { say } = await readyToConfirm();
    await say('fora 1');
    expect((await say('itens')).text).not.toContain('Entra no estoque');
    await say('dentro 1');
    expect((await say('itens')).text).toContain('*Entra no estoque*\n1) ');
  });

  it('"itens" mostra a lista de novo, sem mexer na nota', async () => {
    const { say, drafts } = await readyToConfirm();
    const reply = await say('Itens');
    expect(reply.text).toMatch(/^\*Exemplo · 18\/10 · 3 itens\*/);
    expect(reply.buttons).toEqual([]);
    expect(drafts.rows[0].version).toBe(2);
  });

  it('comando inválido explica, e a nota não muda', async () => {
    const { say, drafts } = await readyToConfirm();
    const reply = await say('fora 9');
    expect(reply.text).toBe('Item 9 não existe na nota (itens 1 a 3)');
    expect(drafts.rows[0].version).toBe(2);
  });

  it('comando incompleto ensina o formato', async () => {
    const { say } = await readyToConfirm();
    expect((await say('desconto 2')).text).toContain('desconto 2 5,00');
  });

  it('tipo lista os ativos, e número fora da lista é recusado', async () => {
    const { say } = await readyToConfirm();
    expect((await say('tipo')).text).toContain('1. Gás\n2. Mercado');
    expect((await say('tipo 9')).text).toMatch(/recebido 9, esperado de 1 a 2/);
  });

  it.each(['fora 4', 'tipo', 'confirmar', 'cancelar', 'desconto 2'])(
    'sem nota aberta, "%s" pede a foto',
    async (text) => {
      expect(await build().say(text)).toEqual({ text: NO_OPEN, buttons: [] });
    },
  );

  it('ajuda responde com ou sem nota aberta', async () => {
    expect((await build().say('ajuda')).text).toBe(GLOSSARY_TEXT);
    const { say } = await readyToConfirm();
    expect((await say('ajuda')).text).toBe(GLOSSARY_TEXT);
  });

  it.each(['quanto vendi hoje?', 'desconto total do mês?', '2'])(
    'pergunta devolve nulo, com nota aberta: %s',
    async (question) => {
      const { chat } = await readyToConfirm();
      expect(await chat.text(DONO, question, quiet)).toBeNull();
    },
  );
});

describe('InvoiceChatService: confirmar', () => {
  it('sem tipo: lista os tipos e não grava', async () => {
    const { photo, say, repo } = build();
    await photo();
    const reply = await say('confirmar');
    expect(reply.text).toContain('1. Gás\n2. Mercado');
    expect(repo.records).toEqual([]);
  });

  it('grava, apaga o rascunho e diz número, valor e estoque', async () => {
    const { chat, repo, drafts, summary } = await readyToConfirm();
    const reply = await chat.button(DONO, summary.buttons[0].id);
    expect(reply).toEqual({
      text: 'Gasto #1 gravado: R$ 1.320,00. Estoque: Bacon.',
      buttons: [],
    });
    expect(repo.records[0]).toMatchObject({
      createdById: DONO.id,
      expenseTypeId: 3,
      description: 'Exemplo',
      amount: '1320.00',
    });
    expect(repo.lots).toHaveLength(1);
    expect(drafts.rows).toEqual([]);
  });

  it('sem estoque nenhum, diz isso', async () => {
    const { say, repo } = await readyToConfirm();
    await say('sem estoque');
    expect((await say('confirmar')).text).toContain('Nada entrou no estoque.');
    expect(repo.lots).toEqual([]);
  });

  it('duas confirmações ao mesmo tempo: um gasto', async () => {
    const { chat, repo, summary } = await readyToConfirm();
    const { id } = summary.buttons[0];
    await Promise.all([chat.button(DONO, id), chat.button(DONO, id)]);
    expect(repo.records).toHaveLength(1);
  });

  it('SEFAZ fora depois da leitura: grava do mesmo jeito', async () => {
    const { say, pages, repo } = await readyToConfirm();
    pages.failWith(new ServiceUnavailableException('fora'));
    await say('confirmar');
    expect(repo.records).toHaveLength(1);
  });

  it('dois ADMIN com a mesma nota: um gasto, e o segundo fica sabendo qual', async () => {
    const { photo, say, repo, drafts } = await readyToConfirm();
    await photo(SOCIA);
    await say('tipo 2', SOCIA);
    await say('confirmar');
    const reply = await say('confirmar', SOCIA);
    expect(reply.text).toContain('Essa nota já está no gasto #1');
    expect(repo.records).toHaveLength(1);
    expect(drafts.rows).toEqual([]);
  });

  it('erro ao gravar: diz o motivo, e a nota continua aberta', async () => {
    const { say, repo, drafts, log } = await readyToConfirm();
    repo.create = () => Promise.reject(new TypeError('CPF 123'));
    const reply = await say('confirmar');
    expect(reply.text).toMatch(/Não consegui/);
    expect(reply.text).not.toContain('CPF');
    expect(drafts.rows[0].status).toBe('OPEN');
    expect(log).toContainEqual({
      event: 'invoice_chat_failed',
      step: 'text',
      userId: DONO.id,
      error: 'TypeError',
    });
  });

  it('o rascunho não encerrou: o gasto se desfaz junto, e a nota continua aberta', async () => {
    const { say, drafts, repo } = await readyToConfirm();
    drafts.finishIn = () => Promise.reject(new TypeError('banco'));
    expect((await say('confirmar')).text).toMatch(/Não consegui/);
    expect(repo.records).toEqual([]);
    expect(drafts.rows[0].status).toBe('OPEN');
  });
});

describe('InvoiceChatService: falha ao mostrar a próxima', () => {
  it.each([
    ['confirmar', 'Gasto #1 gravado: R$ 1.320,00. Estoque: Bacon.'],
    ['cancelar', 'Nota de Exemplo cancelada.'],
  ])('ao %s, ainda diz o que foi feito', async (command, done) => {
    const { secondPhoto, say, drafts, log } = await readyToConfirm();
    await secondPhoto();
    const remove = drafts.remove.bind(drafts);
    drafts.remove = async (id) => {
      await remove(id);
      drafts.current = () => Promise.reject(new TypeError('banco'));
    };
    expect(await say(command)).toEqual({ text: done, buttons: [] });
    expect(log).toContainEqual(
      expect.objectContaining({ event: 'invoice_chat_failed' }),
    );
  });
});

describe('InvoiceChatService: botões', () => {
  it('de resumo antigo: mostra o atual e não grava', async () => {
    const { chat, say, summary, repo } = await readyToConfirm();
    const current = await say('fora 2');
    const reply = await chat.button(DONO, summary.buttons[0].id);
    expect(reply.text).toMatch(/^Esse botão era de um resumo antigo/);
    expect(reply.text).toContain('*Total: R$ 1.283,74*');
    expect(reply.note).toBeUndefined();
    expect(reply.buttons).toEqual(current.buttons);
    expect(repo.records).toEqual([]);
  });

  it('de outra nota: mostra a atual e não grava', async () => {
    const { chat, say, secondPhoto, summary, repo } = await readyToConfirm();
    await secondPhoto();
    await say('cancelar');
    const reply = await chat.button(DONO, summary.buttons[0].id);
    expect(reply.buttons[0].id).toBe('nota:confirmar:2:1');
    expect(repo.records).toEqual([]);
  });

  it('de outro usuário, de nota encerrada ou desconhecido: nota encerrada', async () => {
    const { chat, say, summary, repo } = await readyToConfirm();
    const { id } = summary.buttons[0];
    expect((await chat.button(SOCIA, id)).text).toBe(CLOSED);
    await say('cancelar');
    expect((await chat.button(DONO, id)).text).toBe(CLOSED);
    expect((await chat.button(DONO, 'outro:1')).text).toBe(CLOSED);
    expect(repo.records).toEqual([]);
  });

  it('Cancelar apaga a nota', async () => {
    const { chat, summary, drafts } = await readyToConfirm();
    const reply = await chat.button(DONO, summary.buttons[2].id);
    expect(reply.text).toBe('Nota de Exemplo cancelada.');
    expect(drafts.rows).toEqual([]);
  });
});

describe('InvoiceChatService: tempo e queda', () => {
  it('nota parada há mais de 24 h é apagada na próxima mensagem', async () => {
    const { say, time } = await readyToConfirm();
    time.now = new Date(time.now.getTime() + 24 * 60 * 60 * 1000 + 1);
    expect((await say('confirmar')).text).toBe(NO_OPEN);
  });

  it('na subida, a nota que estava gravando volta a abrir', async () => {
    const { chat, drafts, say } = await readyToConfirm();
    await drafts.claim(1, 2);
    await chat.onApplicationBootstrap();
    expect((await say('confirmar')).text).toContain('Gasto #1 gravado');
  });

  it('nota que entrou por outro caminho: confirmar diz qual é o gasto e encerra', async () => {
    const { chat, drafts, say, summary } = await readyToConfirm();
    const [row] = structuredClone(drafts.rows);
    await say('confirmar');
    drafts.rows = [row];
    const reply = await chat.button(DONO, summary.buttons[0].id);
    expect(reply.text).toContain('Essa nota já está no gasto #1');
    expect(drafts.rows).toEqual([]);
  });

  it('banco fora na subida não derruba o servidor', async () => {
    const { chat, drafts, log } = build();
    drafts.releaseAll = () => Promise.reject(new TypeError('banco'));
    await chat.onApplicationBootstrap();
    expect(log).toEqual([
      { event: 'invoice_chat_startup_failed', error: 'TypeError' },
    ]);
  });

  it('o log só traz etapa, usuário e tempo', async () => {
    const { log } = await readyToConfirm();
    expect(log).toEqual([
      { event: 'invoice_chat_answered', step: 'photo', userId: 1, ms: 0 },
      { event: 'invoice_chat_answered', step: 'text', userId: 1, ms: 0 },
    ]);
  });
});
