import type { SessionUser } from '../auth/session-user.js';
import {
  nfcePageHtml,
  SAVED_PAGE,
  type FixturePage,
} from '../nfce/nfce-page.fixture.js';
import type { InvoiceReply } from './invoice-chat.api.js';
import { buildInvoiceChat, SAMPLE_KEY } from './invoice-chat-fakes.fixture.js';

// A nota de exemplo: 1. Bacon (ligado); 2. REF COLA 350ML, 12 UN, 41,88; 3. CAIXA TERMICA 50L, 1 UN, 1.234,50.
const DONO: SessionUser = { id: 1, name: 'dono', role: 'ADMIN' };
const COLA = '7890000000017';
const quiet = async (): Promise<void> => undefined;

class Conversation {
  readonly scene = buildInvoiceChat();
  last: InvoiceReply = { text: '', buttons: [] };

  async open(page: Partial<FixturePage> = {}): Promise<this> {
    const html = nfcePageHtml({ ...SAVED_PAGE, ...page });
    this.scene.pages.serve(SAMPLE_KEY, html);
    const { chat } = this.scene;
    this.last = await chat.photo(DONO, new Uint8Array([0xff, 0xd8]), quiet);
    await this.say('tipo 2');
    return this;
  }

  /** O texto da resposta; "NULO" quando vai ao assistente. */
  async say(text: string): Promise<string> {
    const reply = await this.scene.chat.text(DONO, text, quiet);
    if (!reply) return 'NULO';
    this.last = reply;
    return reply.text;
  }

  async press(id: string): Promise<string> {
    this.last = await this.scene.chat.button(DONO, id);
    return this.last.text;
  }

  tap(title: string): Promise<string> {
    const found = this.options().find((option) => option.title === title);
    if (found) return this.press(found.id);
    throw new Error(
      `opção "${title}" não está na resposta: recebido [${this.titles().join(', ')}]`,
    );
  }

  titles(): string[] {
    return this.options().map(({ title }) => title);
  }

  options() {
    const rows = this.last.list?.sections.flatMap((section) => section.rows);
    return [...this.last.buttons, ...(rows ?? [])];
  }
}

const opened = (page?: Partial<FixturePage>) => new Conversation().open(page);

describe('ligar itens na conversa', () => {
  it('dois itens, do mais caro ao mais barato, e o resumo só no fim', async () => {
    const talk = await opened();
    expect(talk.titles()).toEqual(['Confirmar', 'Ligar itens (2)', 'Cancelar']);
    expect(await talk.tap('Ligar itens (2)')).toBe(
      '*1 de 2*\nItem 3 · 1 un · CAIXA TERMICA 50L · 1.234,50\n\nQual é o insumo? Escolha na lista ou escreva o nome.',
    );
    expect(talk.titles()).toEqual([
      'Caixa térmica',
      'Não ligar',
      'É de fora da lanchonete',
      'Parar por aqui',
    ]);
    expect(await talk.tap('Não ligar')).toMatch(/^\*2 de 2\*\nItem 2 · 12 un/);
    expect(await talk.tap('Refrigerante cola lata')).toContain(
      'Quantas unidades de Refrigerante cola lata vêm em cada UN da nota?',
    );
    expect(talk.titles()).toEqual(['1 un']);
    expect(await talk.tap('1 un')).toMatch(
      /^Item 2: Refrigerante cola lata, entram 12 un\nItem 3: sem ligação, não pergunto de novo nesta loja\n\n\*Total: /,
    );
    expect(talk.last.text).not.toContain('sem ligação\n');
    expect(talk.titles()).toEqual(['Confirmar', 'Cancelar']);
  });

  it('só grava a ligação e o "não ligar" no Confirmar, e a próxima nota já sabe', async () => {
    const talk = await opened();
    const { repo, linking } = talk.scene;
    await talk.tap('Ligar itens (2)');
    await talk.tap('Não ligar');
    await talk.say('refrigerante cola 2l');
    await talk.say('6');
    expect(repo.stockLinks).toHaveLength(1);
    expect(linking.skips.size).toBe(0);
    expect(await talk.say('confirmar')).toBe(
      'Gasto #1 gravado: R$ 1.320,00. Estoque: Bacon, Refrigerante cola 2L.',
    );
    expect(repo.lots[1]).toMatchObject({ supplyId: 31, quantity: '72' });
    expect(repo.stockLinks[1]).toMatchObject({ code: COLA, baseQuantity: '6' });
    expect([...linking.skips]).toEqual(['2002']);
  });

  it('cancelar a nota não deixa ligação nem "não ligar"', async () => {
    const talk = await opened();
    await talk.tap('Ligar itens (2)');
    await talk.tap('Não ligar');
    await talk.tap('Refrigerante cola lata');
    await talk.tap('1 un');
    await talk.say('cancelar');
    expect(talk.scene.repo.stockLinks).toHaveLength(1);
    expect(talk.scene.linking.skips.size).toBe(0);
  });

  it('o que não é para ligar não volta a ser oferecido nem avisado', async () => {
    const talk = new Conversation();
    talk.scene.linking.skips.add('2002');
    await talk.open();
    expect(talk.titles()).toContain('Ligar itens (1)');
    expect(talk.last.text).toContain('⚠ 1 item sem ligação');
    expect(await talk.say('ligar 3')).toContain('Item 3 · 1 un');
  });

  it('um item só: sem contagem no título', async () => {
    const talk = new Conversation();
    talk.scene.linking.skips.add('2002');
    await talk.open();
    expect(await talk.tap('Ligar itens (1)')).toMatch(/^Item 2 · /);
  });

  it('sete itens: conta até o fim', async () => {
    const [, item] = SAVED_PAGE.items;
    const items = Array.from({ length: 7 }, (_, index) => ({
      ...item,
      code: `90${index}`,
      quantity: '1',
      unitPrice: '10',
      total: '10,00',
    }));
    const talk = await opened({
      items,
      itemsTotal: '70,00',
      discount: '0,00',
      amountDue: '70,00',
    });
    await talk.tap('Ligar itens (7)');
    for (const step of [2, 3, 4, 5, 6, 7])
      expect(await talk.tap('Não ligar')).toMatch(`*${step} de 7*`);
    expect(await talk.tap('Não ligar')).toMatch(/^Item 1: sem ligação/);
  });

  it('código repetido: uma pergunta para as duas linhas', async () => {
    const [bacon, cola] = SAVED_PAGE.items;
    const talk = await opened({
      items: [bacon, cola, cola],
      itemsTotal: '133,00',
      discount: '0,00',
      amountDue: '133,00',
    });
    expect(await talk.tap('Ligar itens (1)')).toMatch(/^Itens 2 e 3 · /);
    expect(await talk.tap('É de fora da lanchonete')).toMatch(
      /^Item 2: fora da lanchonete\nItem 3: fora da lanchonete\n/,
    );
  });
});

describe('ligar: escolha do insumo', () => {
  it('nome que serve a mais de um: mostra os que servem', async () => {
    const talk = await opened();
    await talk.say('ligar 2');
    expect(await talk.say('refrigerante')).toMatch(
      /^Achei 2 insumos com "refrigerante"\./,
    );
    expect(talk.titles()).toContain('Refrigerante cola 2L');
  });

  it('nome que não existe: diz e deixa as saídas', async () => {
    const talk = await opened();
    await talk.say('ligar 2');
    expect(await talk.say('detergente')).toMatch(/^Não achei insumo chamado/);
    expect(talk.titles()).toEqual([
      'Não ligar',
      'É de fora da lanchonete',
      'Parar por aqui',
    ]);
  });

  it('insumo em kg numa linha em KG: sem a segunda pergunta', async () => {
    const talk = await opened();
    expect(await talk.say('ligar 1')).toContain('Item 1 · 1,234 kg');
    // Já ligado: "Não ligar" não apaga a ligação gravada, então não aparece.
    expect(talk.titles()).not.toContain('Não ligar');
    expect(await talk.say('queijo prato')).toMatch(
      /^Item 1: Queijo prato, entram 1,234 kg\n/,
    );
  });

  it('insumo sem controle de estoque: avisa que fica só no gasto', async () => {
    const talk = await opened();
    await talk.say('ligar 3');
    await talk.tap('Caixa térmica');
    expect(await talk.say('1')).toMatch(
      /^Item 3: Caixa térmica, só no gasto \(sem controle de estoque\)\n/,
    );
  });

  it('número que não dá para entender: pergunta de novo', async () => {
    const talk = await opened();
    await talk.say('ligar 2');
    await talk.tap('Refrigerante cola 2L');
    expect(talk.titles()).toEqual(['6 un', '1 un']);
    expect(await talk.say('meia dúzia')).toMatch(
      /^Não entendi "meia dúzia". Escreva só o número, como 12\.\n/,
    );
    expect(await talk.say('6 un')).toContain('entram 72 un');
  });

  it('insumo desativado no meio: diz e não perde a nota', async () => {
    const talk = await opened();
    await talk.say('ligar 2');
    const { id } = talk.options()[0];
    talk.scene.linking.supplies = [];
    expect(await talk.press(id)).toMatch(/não está mais ativo/);
    expect(talk.scene.drafts.rows).toHaveLength(1);
  });
});

describe('ligar: sair no meio', () => {
  it('parar volta ao resumo com o que já foi escolhido', async () => {
    const talk = await opened();
    await talk.tap('Ligar itens (2)');
    await talk.tap('Caixa térmica');
    await talk.tap('1 un');
    expect(await talk.tap('Parar por aqui')).toMatch(/^Item 3: Caixa térmica/);
    expect(talk.titles()).toContain('Ligar itens (1)');
  });

  it('parar sem responder nada: só o resumo', async () => {
    const talk = await opened();
    await talk.tap('Ligar itens (2)');
    expect(await talk.say('parar')).toMatch(/^\*Total: /);
  });

  it('confirmar no meio grava o que há e diz quantos faltaram', async () => {
    const talk = await opened();
    await talk.tap('Ligar itens (2)');
    await talk.tap('Caixa térmica');
    await talk.tap('1 un');
    expect(await talk.say('confirmar')).toBe(
      'Gasto #1 gravado: R$ 1.320,00. Estoque: Bacon. 1 item ficou sem ligação.',
    );
  });

  it('pergunta ao assistente no meio não perde a ligação', async () => {
    const talk = await opened();
    await talk.tap('Ligar itens (2)');
    expect(await talk.say('quanto vendi hoje?')).toBe('NULO');
    expect(await talk.say('vendas de hoje')).toBe('NULO');
    expect(await talk.say('2')).toBe('NULO');
    expect(await talk.say('caixa térmica')).toContain('Quantas unidades');
  });

  it('correção no meio vale e devolve o resumo', async () => {
    const talk = await opened();
    await talk.tap('Ligar itens (2)');
    expect(await talk.say('fora 2')).toMatch(/^Item 2: fora da lanchonete\n/);
    expect(await talk.say('caixa térmica')).toBe('NULO');
  });

  it('botão antigo mostra a pergunta atual e não grava', async () => {
    const talk = await opened();
    const confirm = talk.last.buttons[0].id;
    await talk.tap('Ligar itens (2)');
    expect(await talk.press(confirm)).toMatch(
      /^Esse botão era de um resumo antigo.*\n\n\*1 de 2\*/,
    );
    expect(talk.scene.repo.records).toEqual([]);
  });

  it('depois de 10 minutos o texto volta a ser do assistente; o botão ainda vale', async () => {
    const talk = await opened();
    await talk.tap('Ligar itens (2)');
    expect(await talk.scene.chat.askingUntil(DONO)).toBe(
      '2026-09-22T22:10:00.000Z',
    );
    talk.scene.time.now = new Date('2026-09-22T22:10:01Z');
    expect(await talk.scene.chat.askingUntil(DONO)).toBeNull();
    expect(await talk.say('caixa térmica')).toBe('NULO');
    expect(await talk.tap('Caixa térmica')).toContain('Quantas unidades');
  });

  it('nada para ligar: ensina a trocar uma ligação', async () => {
    const talk = new Conversation();
    talk.scene.linking.skips.add('2002').add(COLA);
    await talk.open();
    expect(await talk.say('ligar')).toMatch(/^Não falta ligar nenhum item/);
  });
});

describe('ligar: alguém mexeu em Compras durante a conversa', () => {
  it('vale o de lá: mostra de novo e não grava', async () => {
    const talk = await opened();
    const { repo } = talk.scene;
    await talk.say('ligar 2');
    await talk.tap('Refrigerante cola 2L');
    await talk.say('6');
    const other = { supplyId: 32, supplyName: 'Refrigerante cola lata' };
    repo.stockLinks.push({ ...repo.stockLinks[0], ...other, code: COLA });
    expect(await talk.say('confirmar')).toMatch(/^\*Total: /);
    expect(talk.last.note).toMatch(/^Um item foi ligado em Compras/);
    expect(talk.last.note).toContain('Refrigerante cola lata');
    expect(repo.records).toEqual([]);
    expect(await talk.say('confirmar')).toMatch(/^Gasto #1 gravado/);
  });

  it('falha ao gravar a ligação: nada fica, e a nota continua aberta', async () => {
    const talk = await opened();
    const { repo, linking, drafts } = talk.scene;
    linking.saveAll = () => Promise.reject(new TypeError('banco'));
    expect(await talk.say('confirmar')).toMatch(/^Não consegui/);
    expect(repo.records).toEqual([]);
    expect(drafts.rows[0].status).toBe('OPEN');
  });
});

describe('limites da Meta', () => {
  it('muitas sugestões de nome comprido cabem em 10 linhas', async () => {
    const talk = new Conversation();
    const { linking } = talk.scene;
    linking.supplies = Array.from({ length: 12 }, (_, index) => ({
      ...linking.supplies[1],
      id: 100 + index,
      name: `Refrigerante cola de garrafa grande retornável ${index}`,
    }));
    await talk.open();
    await talk.say('ligar 2');
    const rows = talk.options();
    expect(rows).toHaveLength(10);
    for (const { title, description = '' } of rows) {
      expect(title.length).toBeLessThanOrEqual(24);
      expect(description.length).toBeLessThanOrEqual(72);
    }
    expect(await talk.say('cola retornável')).toMatch(/^Há 12 insumos com/);
  });
});
