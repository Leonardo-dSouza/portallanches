import type { SessionUser } from '../auth/session-user.js';
import { nfcePageHtml, SAVED_PAGE } from '../nfce/nfce-page.fixture.js';
import { RECEIPT } from './domain/receipt.fixture.js';
import { buildInvoiceChat, SAMPLE_KEY } from './invoice-chat-fakes.fixture.js';

const DONO: SessionUser = { id: 1, name: 'dono', role: 'ADMIN' };
const NO_OPEN = 'Não há nota aberta. Mande a foto do cupom.';
const quiet = async (): Promise<void> => undefined;

function build() {
  const context = buildInvoiceChat();
  context.pages.serve(SAMPLE_KEY, nfcePageHtml(SAVED_PAGE));
  const { chat } = context;
  return {
    ...context,
    photo: () => chat.photo(DONO, new Uint8Array([0xff, 0xd8]), quiet),
    say: async (text: string) =>
      (await chat.text(DONO, text, quiet)) ?? { text: 'NULO', buttons: [] },
  };
}

/** Nota aberta e com o tipo já escolhido: versão 2. */
async function readyToConfirm() {
  const context = build();
  await context.photo();
  await context.say('tipo 2');
  return context;
}

/** Nota de 13 itens de R$ 10,00, com R$ 13,12 de desconto: a soma dos quatro da mensagem real. */
async function longInvoiceOpen() {
  const context = build();
  const [item] = SAVED_PAGE.items;
  const items = Array.from({ length: 13 }, (_, index) => ({
    ...item,
    description: `ITEM ${index + 1}`,
    quantity: '1',
    unitPrice: '10',
    total: '10,00',
  }));
  const totals = { itemsTotal: '130,00', discount: '13,12' };
  context.pages.serve(
    SAMPLE_KEY,
    nfcePageHtml({ ...SAVED_PAGE, items, ...totals, amountDue: '116,88' }),
  );
  await context.photo();
  return context;
}

describe('InvoiceChatService: várias correções numa mensagem', () => {
  it('a mensagem real de 2026-12-30: um resumo só e uma versão nova só', async () => {
    const { say, drafts } = await longInvoiceOpen();
    const reply = await say(
      'Desconto no itens 13 6,24\nDesconto no item 12 3,60\nDesconto no item 11 1,60\n\nDesconto no item 2 1,68',
    );
    expect(reply.buttons[0].id).toBe('nota:confirmar:1:2');
    expect(reply.text).toMatch(
      /^Item 2: desconto de 1,68\nItem 11: desconto de 1,60\n/,
    );
    expect(reply.note).toBeUndefined();
    expect(drafts.rows[0].choices.itemDiscounts).toEqual([
      { position: 13, discount: '6.24' },
      { position: 12, discount: '3.60' },
      { position: 11, discount: '1.60' },
      { position: 2, discount: '1.68' },
    ]);
  });

  it.each([
    ['Desconto 11 1,60\nDesconto 12 3,60', [11, 12]],
    ['Descknto 11 1,60', [11]],
  ])('%j', async (text, positions) => {
    const { say, drafts } = await longInvoiceOpen();
    await say(text);
    const { itemDiscounts } = drafts.rows[0].choices;
    expect(itemDiscounts.map(({ position }) => position)).toEqual(positions);
  });

  it('comandos diferentes na mesma mensagem', async () => {
    const { say, drafts } = await readyToConfirm();
    await say('fora 2\ntipo 1\ndia 20/9');
    expect(drafts.rows[0]).toMatchObject({
      version: 3,
      choices: { outsidePositions: [2], businessDate: '2026-09-20' },
    });
    expect(drafts.rows[0].choices.expenseTypeId).not.toBe(3);
  });

  it('a ordem das linhas não importa para o limite do desconto', async () => {
    const { say, drafts } = await readyToConfirm();
    await say('desconto 1 5,00');
    await say('desconto 2 4,00\ndesconto 1 0');
    expect(drafts.rows[0].choices.itemDiscounts).toEqual([
      { position: 2, discount: '4.00' },
    ]);
  });

  it.each([
    [
      'desconto 1 1,00\n\ndesconto 2',
      'Nada mudou na nota. Não entendi a linha 2: "desconto 2".\nFormato certo: desconto 2 5,00 (R$ 5,00 de desconto no item 2).\nCorrija e mande todas as linhas de novo.',
    ],
    [
      'fora 2\ncebola',
      'Nada mudou na nota. Não entendi a linha 2: "cebola".\nFormato certo: fora 4 (o item 4 não é da lanchonete) ou desconto 2 5,00 (R$ 5,00 de desconto no item 2).\nCorrija e mande todas as linhas de novo.',
    ],
    [
      'fora 2\nfora 9',
      'Nada mudou na nota. Linha 2, "fora 9": Item 9 não existe na nota (itens 1 a 3)',
    ],
    [
      'fora 2\ntipo 9',
      'Nada mudou na nota. Linha 2, "tipo 9": Tipo de gasto que não existe: recebido 9, esperado de 1 a 2. Escreva tipo para ver a lista',
    ],
    [
      'desconto 1 5,00\ndesconto 2 1,00',
      'Nada mudou na nota. Linha 2, "desconto 2 1,00": ',
    ],
    [
      'fora 2\nconfirmar',
      'Nada mudou na nota. A linha 2, "confirmar", vai sozinha, em outra mensagem.',
    ],
  ])('tudo ou nada: %j', async (text, message) => {
    const { say, drafts, repo } = await readyToConfirm();
    const before = { ...drafts.rows[0] };
    const reply = await say(text);
    expect(reply.text.startsWith(message)).toBe(true);
    expect(drafts.rows[0]).toEqual(before);
    expect(repo.records).toEqual([]);
  });

  it('sem nota aberta, pede a foto; com pergunta no meio, é do assistente', async () => {
    const { say } = build();
    expect((await say('fora 2\nfora 3')).text).toBe(NO_OPEN);
    expect((await say('fora 2\nquanto vendi hoje?')).text).toBe('NULO');
  });
});

describe('InvoiceChatService: correção não entendida', () => {
  it.each([
    [
      'desconto 1,60 no item 11',
      'desconto 2 5,00 (R$ 5,00 de desconto no item 2)',
    ],
    ['confrmar', 'confirmar'],
    [
      'cem estoque 2',
      'sem estoque 2 (o item 2 não entra no estoque) ou com estoque 2 (o item 2 volta a entrar)',
    ],
  ])('com nota aberta, %j explica o formato', async (text, format) => {
    const { say, drafts } = await readyToConfirm();
    expect(await say(text)).toEqual({
      text: `Não entendi, e a nota não mudou.\nFormato certo: ${format}.\nPara várias correções, mande uma por linha. Se era uma pergunta, termine com "?".`,
      buttons: [],
    });
    expect(drafts.rows[0].version).toBe(2);
  });

  it('sem nota aberta, segue para o assistente', async () => {
    expect((await build().say('desconto 1,60 no item 11')).text).toBe('NULO');
  });
});

describe('InvoiceChatService: cupom colado em texto', () => {
  it.each([
    ['sem nota aberta', build],
    ['com nota aberta', readyToConfirm],
  ])('%s: diz que não grava e o que fazer', async (_case, start) => {
    const { say, repo, pages } = await start();
    const queries = pages.queries.length;
    expect(await say(RECEIPT)).toEqual({
      text: 'Isso parece um cupom colado. Ainda não lanço nota por texto, e nada foi gravado.\n\nMande a foto do QR Code do cupom ou escreva o gasto, como:\ngastei 35,90 no Mercado Exemplo',
      buttons: [],
    });
    expect(repo.records).toEqual([]);
    expect(pages.queries).toHaveLength(queries);
  });
});
