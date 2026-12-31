import { ConflictException } from '@nestjs/common';
import type { PrismaClient } from '../../generated/prisma/client.js';
import {
  choicesOf,
  sampleInvoice,
  sampleReceipt,
} from '../invoice-chat-fakes.fixture.js';
import { PrismaInvoiceDraftRepository } from './prisma-invoice-draft.repository.js';

interface DraftRow {
  id: number;
  userId: number;
  accessKey: string | null;
  invoice: unknown;
  choices: unknown;
  version: number;
  status: 'OPEN' | 'SAVING';
  updatedAt: Date;
}

interface DraftWhere {
  id?: number;
  userId?: number;
  accessKey?: null;
  version?: number;
  status?: DraftRow['status'];
  updatedAt?: { lt: Date };
}

const NOW = new Date('2026-12-23T18:00:00Z');

/** Tabela em memória com o recorte do Prisma que o repositório usa; guarda JSON como o banco. */
class FakeDraftTable {
  rows: DraftRow[] = [];

  private matching(where: DraftWhere): DraftRow[] {
    const { updatedAt, ...exact } = where;
    return this.rows.filter(
      (row) =>
        (!updatedAt || row.updatedAt < updatedAt.lt) &&
        Object.entries(exact).every(
          ([field, value]) => row[field as keyof DraftRow] === value,
        ),
    );
  }

  createMany = async ({ data }: { data: Partial<DraftRow>[] }) => {
    const [row] = data;
    const repeated = this.rows.some(
      (r) => r.userId === row.userId && r.accessKey === row.accessKey,
    );
    if (repeated) return { count: 0 };
    this.rows.push({
      id: this.rows.length + 1,
      version: 1,
      status: 'OPEN',
      updatedAt: NOW,
      ...JSON.parse(JSON.stringify(row)),
    });
    return { count: 1 };
  };

  create = async ({ data }: { data: Partial<DraftRow> }) => {
    this.rows.push({
      id: this.rows.length + 1,
      version: 1,
      status: 'OPEN',
      updatedAt: NOW,
      ...JSON.parse(JSON.stringify(data)),
    });
  };

  findMany = async ({ where }: { where: DraftWhere }) => this.matching(where);

  findFirst = async ({ where }: { where: DraftWhere }) =>
    this.matching(where).sort((a, b) => a.id - b.id)[0] ?? null;

  count = async ({ where }: { where: DraftWhere }) =>
    this.matching(where).length;

  updateMany = async (args: { where: DraftWhere; data: UpdateData }) => {
    const rows = this.matching(args.where);
    for (const row of rows) {
      const { version, ...fields } = args.data;
      Object.assign(row, JSON.parse(JSON.stringify(fields)));
      if (version) row.version += version.increment;
    }
    return { count: rows.length };
  };

  deleteMany = async ({ where }: { where: DraftWhere }) => {
    const gone = new Set(this.matching(where));
    this.rows = this.rows.filter((row) => !gone.has(row));
    return { count: gone.size };
  };

  asClient(): PrismaClient {
    const client = {
      invoiceDraft: this,
      $queryRaw: async () => [],
      $transaction: async (run: (tx: unknown) => Promise<unknown>) =>
        run(client),
    };
    return client as unknown as PrismaClient;
  }
}

interface UpdateData {
  version?: { increment: number };
  status?: DraftRow['status'];
  choices?: unknown;
}

const OTHER_KEY = '35261011222333000181650010000098761123456789';

function build() {
  const table = new FakeDraftTable();
  return { table, drafts: new PrismaInvoiceDraftRepository(table.asClient()) };
}

async function withDraft() {
  const built = build();
  await built.drafts.add(1, sampleInvoice(), choicesOf());
  return built;
}

describe('PrismaInvoiceDraftRepository', () => {
  it('devolve a nota como foi lida, com a emissão em Date', async () => {
    const { drafts } = await withDraft();
    const draft = await drafts.current(1);
    expect(draft).toEqual({
      id: 1,
      userId: 1,
      invoice: sampleInvoice(),
      choices: choicesOf(),
      version: 1,
    });
    expect(draft?.invoice.issuedAt).toBeInstanceOf(Date);
  });

  it('a mesma nota do mesmo usuário não abre duas vezes; de outro usuário, sim', async () => {
    const { drafts } = await withDraft();
    expect(await drafts.add(1, sampleInvoice(), choicesOf())).toBe(
      'already_open',
    );
    expect(await drafts.add(2, sampleInvoice(), choicesOf())).toBe('added');
  });

  it('cupom sem chave: guarda e devolve; o mesmo de novo não abre outro, outro cupom abre', async () => {
    const { drafts } = build();
    const receipt = sampleReceipt();
    expect(await drafts.add(1, receipt, choicesOf())).toBe('added');
    expect((await drafts.current(1))?.invoice).toEqual(receipt);
    expect(await drafts.add(1, receipt, choicesOf())).toBe('already_open');
    expect(await drafts.add(2, receipt, choicesOf())).toBe('added');
    const other = sampleReceipt({ amountDue: '9.90' });
    expect(await drafts.add(1, other, choicesOf())).toBe('added');
  });

  it('cupom com número e sem chave não está no formato: some', async () => {
    const { drafts, table } = build();
    await drafts.add(1, sampleReceipt(), choicesOf());
    table.rows[0].invoice = { ...sampleReceipt(), number: 5 };
    expect(await drafts.current(1)).toBeNull();
  });

  it('a atual é a mais antiga aberta, e a contagem é só do usuário', async () => {
    const { drafts } = await withDraft();
    await drafts.add(1, sampleInvoice({ accessKey: OTHER_KEY }), choicesOf());
    await drafts.add(2, sampleInvoice(), choicesOf());
    expect((await drafts.current(1))?.id).toBe(1);
    expect(await drafts.openCount(1)).toBe(2);
    expect(await drafts.current(9)).toBeNull();
  });

  it('gravar escolhas sobe a versão; de um rascunho velho dá 409', async () => {
    const { drafts } = await withDraft();
    const old = (await drafts.current(1))!;
    const changed = choicesOf({ outsidePositions: [2] });
    const saved = await drafts.saveChoices(old, changed);
    expect(saved).toEqual({ ...old, choices: changed, version: 2 });
    expect(await drafts.current(1)).toEqual(saved);
    await expect(drafts.saveChoices(old, choicesOf())).rejects.toThrow(
      ConflictException,
    );
  });

  it('nota aberta na versão anterior, sem as ligações, continua valendo', async () => {
    const { drafts, table } = await withDraft();
    const {
      links: _links,
      skippedCodes: _skips,
      linking: _linking,
      ...old
    } = choicesOf();
    table.rows[0].choices = old;
    expect((await drafts.current(1))?.choices).toEqual(choicesOf());
  });

  it('encerra na transação só a nota reservada; aberta dá 409 e fica', async () => {
    const { drafts, table } = await withDraft();
    const tx = table.asClient();
    await expect(drafts.finishIn(tx, 1)).rejects.toThrow(ConflictException);
    expect(table.rows).toHaveLength(1);
    await drafts.claim(1, 1);
    await drafts.finishIn(tx, 1);
    expect(table.rows).toEqual([]);
  });

  it('dois claim da mesma versão: só um vence', async () => {
    const { drafts } = await withDraft();
    const claims = await Promise.all([drafts.claim(1, 1), drafts.claim(1, 1)]);
    expect(claims.sort()).toEqual([false, true]);
    expect(await drafts.current(1)).toBeNull();
  });

  it('claim de versão antiga é falso', async () => {
    const { drafts } = await withDraft();
    await drafts.saveChoices((await drafts.current(1))!, choicesOf());
    expect(await drafts.claim(1, 1)).toBe(false);
  });

  it('release e releaseAll voltam a abrir', async () => {
    const { drafts } = await withDraft();
    await drafts.claim(1, 1);
    await drafts.release(1);
    expect((await drafts.current(1))?.id).toBe(1);
    await drafts.claim(1, 1);
    await drafts.releaseAll();
    expect((await drafts.current(1))?.id).toBe(1);
  });

  it('remove tira a nota', async () => {
    const { drafts, table } = await withDraft();
    await drafts.remove(1);
    expect(table.rows).toEqual([]);
  });

  it('apaga só a aberta parada desde antes da hora dada', async () => {
    const { drafts, table } = await withDraft();
    await drafts.add(1, sampleInvoice({ accessKey: OTHER_KEY }), choicesOf());
    table.rows[0].updatedAt = new Date('2026-12-22T10:00:00Z');
    const dayBefore = new Date('2026-12-22T18:00:00Z');
    expect(await drafts.deleteIdleSince(dayBefore)).toBe(1);
    expect((await drafts.current(1))?.id).toBe(2);
  });

  it('JSON fora do formato é apagado, e vale a próxima nota', async () => {
    const { drafts, table } = await withDraft();
    await drafts.add(1, sampleInvoice({ accessKey: OTHER_KEY }), choicesOf());
    table.rows[0].invoice = { accessKey: 'x' };
    expect((await drafts.current(1))?.id).toBe(2);
    expect(table.rows.map((row) => row.id)).toEqual([2]);
  });
});
