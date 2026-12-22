import type { PrismaClient } from '../generated/prisma/client.js';
import { PrismaUserRepository } from './prisma-user.repository.js';

/** Tabela de usuários que só guarda a consulta feita. */
class FakeUserTable {
  received: unknown = null;
  readonly findFirst = (args: unknown) => {
    this.received = args;
    return Promise.resolve({ id: 1, name: 'dono', role: 'ADMIN' });
  };

  asClient(): PrismaClient {
    return { user: this } as unknown as PrismaClient;
  }
}

describe('PrismaUserRepository.findActiveAdmin', () => {
  it('só ADMIN ativo, e sem a senha', async () => {
    const table = new FakeUserTable();
    const repository = new PrismaUserRepository(table.asClient());

    const admin = await repository.findActiveAdmin('dono');

    expect(admin).toEqual({ id: 1, name: 'dono', role: 'ADMIN' });
    expect(table.received).toEqual({
      where: { username: 'dono', active: true, role: 'ADMIN' },
      select: { id: true, name: true, role: true },
    });
  });
});
