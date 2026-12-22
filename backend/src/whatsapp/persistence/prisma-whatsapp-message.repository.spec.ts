import type { PrismaClient } from '../../generated/prisma/client.js';
import { PrismaWhatsappMessageRepository } from './prisma-whatsapp-message.repository.js';

const AT = new Date('2026-12-22T18:00:00.000Z');
const MESSAGE = {
  metaId: 'wamid.UM',
  userId: 1,
  phone: '5511900000001',
  sentAt: AT,
  receivedAt: AT,
};

/** Tabela de mentira: guarda os argumentos e devolve o que o teste preparou. */
class FakeWhatsappTable {
  readonly calls: { op: string; args: unknown }[] = [];
  inserted: { id: number }[] = [];
  rows: unknown[] = [];
  found: unknown = null;
  sum: number | null = null;

  private reply<T>(op: string, args: unknown, value: T): Promise<T> {
    this.calls.push({ op, args });
    return Promise.resolve(value);
  }

  createManyAndReturn = (args: unknown) =>
    this.reply('createManyAndReturn', args, this.inserted);
  updateManyAndReturn = (args: unknown) =>
    this.reply('updateManyAndReturn', args, this.rows);
  update = (args: unknown) => this.reply('update', args, {});
  findFirst = (args: unknown) => this.reply('findFirst', args, this.found);
  aggregate = (args: unknown) =>
    this.reply('aggregate', args, { _sum: { sentCount: this.sum } });
  deleteMany = (args: unknown) => this.reply('deleteMany', args, { count: 4 });

  asClient(): PrismaClient {
    return { whatsappMessage: this } as unknown as PrismaClient;
  }
}

function setup() {
  const table = new FakeWhatsappTable();
  const repository = new PrismaWhatsappMessageRepository(table.asClient());
  return { table, repository };
}

describe('PrismaWhatsappMessageRepository', () => {
  it('registra pulando a repetida: nova devolve o id, repetida devolve nulo', async () => {
    const { table, repository } = setup();
    table.inserted = [{ id: 7 }];
    expect(await repository.record(MESSAGE)).toBe(7);

    table.inserted = [];
    expect(await repository.record(MESSAGE)).toBeNull();
    expect(table.calls[0].args).toMatchObject({
      data: [MESSAGE],
      skipDuplicates: true,
    });
  });

  it('última resposta: do mesmo usuário e celular, e só linha com resposta', async () => {
    const { table, repository } = setup();
    expect(await repository.lastAnswerId(1, MESSAGE.phone)).toBeNull();

    table.found = { answerMessageId: 42 };
    expect(await repository.lastAnswerId(1, MESSAGE.phone)).toBe(42);
    expect(table.calls[0].args).toMatchObject({
      where: {
        userId: 1,
        phone: MESSAGE.phone,
        answerMessageId: { not: null },
      },
      orderBy: { id: 'desc' },
    });
  });

  it('na subida só o que ficou RECEIVED vira FAILED', async () => {
    const { table, repository } = setup();
    const pending = { id: 1, userId: 1, phone: 'x', sentCount: 0, sentAt: AT };
    table.rows = [pending];

    expect(await repository.failPending(AT)).toEqual([pending]);
    expect(table.calls[0].args).toMatchObject({
      where: { status: 'RECEIVED' },
      data: { status: 'FAILED', finishedAt: AT },
    });
  });

  it('soma as enviadas do mês; sem linha é zero', async () => {
    const { table, repository } = setup();
    expect(await repository.sentSince(AT)).toBe(0);

    table.sum = 801;
    expect(await repository.sentSince(AT)).toBe(801);
  });

  it('conta envio, liga a resposta, fecha e apaga as velhas', async () => {
    const { table, repository } = setup();

    await repository.addSent(7);
    await repository.attachAnswer(7, 42);
    await repository.finish(7, { status: 'ANSWERED', at: AT });

    expect(table.calls.map((call) => call.args)).toEqual([
      { where: { id: 7 }, data: { sentCount: { increment: 1 } } },
      { where: { id: 7 }, data: { answerMessageId: 42 } },
      { where: { id: 7 }, data: { status: 'ANSWERED', finishedAt: AT } },
    ]);
    expect(await repository.deleteBefore(AT)).toBe(4);
  });
});
