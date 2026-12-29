import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';
import { detailsOf } from '../bot-actions-fakes.fixture.js';
import { DraftTaken } from './action-draft-repository.js';
import { PrismaActionDraftRepository } from './prisma-action-draft.repository.js';

interface DraftRow {
  id: number;
  userId: number;
  kind: string;
  details: unknown;
  version: number;
  status: 'OPEN' | 'DONE' | 'CANCELED';
  resultText: string | null;
  updatedAt: Date;
}

type StatusFilter = DraftRow['status'] | { not: DraftRow['status'] };

interface DraftWhere {
  id?: number;
  userId?: number;
  version?: number;
  status?: StatusFilter;
  updatedAt?: { lt: Date };
  OR?: DraftWhere[];
}

interface UpdateData {
  version?: { increment: number };
  [field: string]: unknown;
}

const NOW = new Date('2026-12-29T18:00:00Z');

function statusMatches(row: DraftRow, filter: StatusFilter): boolean {
  return typeof filter === 'string'
    ? row.status === filter
    : row.status !== filter.not;
}

function matches(row: DraftRow, where: DraftWhere): boolean {
  const { OR, status, updatedAt, ...exact } = where;
  if (OR && !OR.some((option) => matches(row, option))) return false;
  if (status && !statusMatches(row, status)) return false;
  if (updatedAt && row.updatedAt >= updatedAt.lt) return false;
  return Object.entries(exact).every(
    ([field, value]) => row[field as keyof DraftRow] === value,
  );
}

/** Tabela em memória com o recorte do Prisma que o repositório usa; guarda JSON como o banco. */
class FakeDraftTable {
  rows: DraftRow[] = [];

  create = async ({ data }: { data: Partial<DraftRow> }) => {
    const row = {
      id: this.rows.length + 1,
      version: 1,
      status: 'OPEN',
      resultText: null,
      updatedAt: NOW,
      ...JSON.parse(JSON.stringify(data)),
    } as DraftRow;
    this.rows.push(row);
    return row;
  };

  findFirst = async ({ where }: { where: DraftWhere }) =>
    this.rows.find((row) => matches(row, where)) ?? null;

  findMany = async ({ where }: { where: DraftWhere }) =>
    this.rows.filter((row) => matches(row, where));

  updateMany = async (args: { where: DraftWhere; data: UpdateData }) => {
    const rows = this.rows.filter((row) => matches(row, args.where));
    for (const row of rows) {
      const { version, ...fields } = args.data;
      Object.assign(row, JSON.parse(JSON.stringify(fields)));
      if (version) row.version += version.increment;
    }
    return { count: rows.length };
  };

  deleteMany = async ({ where }: { where: DraftWhere }) => {
    this.rows = this.rows.filter((row) => !matches(row, where));
  };

  asClient(): PrismaClient & Prisma.TransactionClient {
    return { botActionDraft: this } as unknown as PrismaClient &
      Prisma.TransactionClient;
  }
}

async function withDraft() {
  const table = new FakeDraftTable();
  const client = table.asClient();
  const drafts = new PrismaActionDraftRepository(client);
  const draft = await drafts.add(1, detailsOf());
  return { table, client, drafts, draft };
}

describe('PrismaActionDraftRepository', () => {
  it('devolve o lançamento como foi guardado, só para o dono', async () => {
    const { drafts, draft } = await withDraft();
    expect(draft).toEqual({
      id: 1,
      userId: 1,
      version: 1,
      details: detailsOf(),
    });
    expect(await drafts.find(1, 1)).toEqual({
      ...draft,
      status: 'OPEN',
      resultText: null,
    });
    expect(await drafts.find(2, 1)).toBeNull();
    expect(await drafts.listOpen(1)).toMatchObject([draft]);
    expect(await drafts.listOpen(2)).toEqual([]);
  });

  it('mudar o que se espera não sobe a versão; de um rascunho velho não faz nada', async () => {
    const { drafts, draft } = await withDraft();
    const until = '2026-12-29T18:10:00.000Z';
    const asked = { field: 'confirm' as const, line: 0, until };
    await drafts.wait(draft, asked);
    expect(await drafts.listOpen(1)).toMatchObject([
      { version: 1, details: { asked } },
    ]);
    await drafts.save(draft, draft.details);
    await drafts.wait(draft, asked);
    expect(await drafts.listOpen(1)).toMatchObject([
      { version: 2, details: { asked: null } },
    ]);
  });

  it('gravar sobe a versão; de um rascunho velho é DraftTaken', async () => {
    const { drafts, draft } = await withDraft();
    const changed = detailsOf({ amount: '25.00' });
    const saved = await drafts.save(draft, changed);
    expect(saved).toEqual({ ...draft, details: changed, version: 2 });
    expect(await drafts.listOpen(1)).toMatchObject([saved]);
    await expect(drafts.save(draft, changed)).rejects.toThrow(DraftTaken);
  });

  it('encerrar guarda o resultado, e só uma vez', async () => {
    const { client, drafts, draft } = await withDraft();
    await drafts.finishIn(client, draft, 'gasto #153');
    expect(await drafts.find(1, 1)).toMatchObject({
      status: 'DONE',
      resultText: 'gasto #153',
    });
    await expect(drafts.finishIn(client, draft, 'gasto #154')).rejects.toThrow(
      'recebida a versão 1',
    );
    expect((await drafts.find(1, 1))?.resultText).toBe('gasto #153');
  });

  it('cancelar vale uma vez; depois não encerra', async () => {
    const { client, drafts, draft } = await withDraft();
    expect(await drafts.cancel(draft)).toBe(true);
    expect(await drafts.cancel(draft)).toBe(false);
    await expect(drafts.finishIn(client, draft, 'x')).rejects.toThrow(
      DraftTaken,
    );
  });

  it('limpa o aberto parado e o encerrado antigo, cada um no seu prazo', async () => {
    const { table, client, drafts, draft } = await withDraft();
    const done = await drafts.add(1, detailsOf());
    await drafts.finishIn(client, done, 'gasto #1');
    const twoDaysAgo = new Date('2026-12-27T18:00:00Z');
    for (const row of table.rows) row.updatedAt = twoDaysAgo;
    const idle = new Date('2026-12-28T18:00:00Z');
    await drafts.purge({ idle, closed: new Date('2026-10-01T00:00:00Z') });
    expect(table.rows.map((row) => row.id)).toEqual([done.id]);
    expect(await drafts.find(1, draft.id)).toBeNull();
    await drafts.purge({ idle, closed: idle });
    expect(table.rows).toEqual([]);
  });

  it.each([{ kind: 'outro' }, { details: { lines: [] } }])(
    'fora do formato vale como inexistente (%#)',
    async (change) => {
      const { table, drafts } = await withDraft();
      Object.assign(table.rows[0], change);
      expect(await drafts.find(1, 1)).toBeNull();
      expect(await drafts.listOpen(1)).toEqual([]);
    },
  );
});
