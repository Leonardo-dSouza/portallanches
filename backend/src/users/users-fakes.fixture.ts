import { hashPassword } from '../auth/password-hasher.js';
import type {
  NewUserData,
  UserRecord,
  UsersRepository,
} from './users-repository.js';

type FakeUserFields = Pick<UserRecord, 'id' | 'username' | 'role'> &
  Partial<UserRecord>;

const fakeUser = (fields: FakeUserFields): UserRecord => ({
  name: fields.username,
  superAdmin: false,
  active: true,
  ...fields,
});

/** Usuários em memória: super admin (1, senha admin123), caixa (2, senha caixa123) e dois admins comuns (3 e 4). */
export class FakeUsersRepository implements UsersRepository {
  readonly hashes = new Map<number, string>([
    [1, hashPassword('admin123')],
    [2, hashPassword('caixa123')],
  ]);
  readonly rows: UserRecord[] = [
    fakeUser({ id: 1, username: 'admin', role: 'ADMIN', superAdmin: true }),
    fakeUser({ id: 2, username: 'caixa', role: 'CAIXA' }),
    fakeUser({ id: 3, username: 'ana', role: 'ADMIN' }),
    fakeUser({ id: 4, username: 'bia', role: 'ADMIN' }),
  ];

  async list(): Promise<UserRecord[]> {
    return this.rows;
  }

  async findById(id: number): Promise<UserRecord | null> {
    return this.rows.find((r) => r.id === id) ?? null;
  }

  async findPasswordHash(id: number): Promise<string | null> {
    return this.hashes.get(id) ?? null;
  }

  async create(data: NewUserData): Promise<UserRecord> {
    const { passwordHash, ...rest } = data;
    const row = {
      id: this.rows.length + 1,
      active: true,
      superAdmin: false,
      ...rest,
    };
    this.rows.push(row);
    this.hashes.set(row.id, passwordHash);
    return row;
  }

  async update(
    id: number,
    changes: Pick<UserRecord, 'name' | 'role' | 'active'>,
  ): Promise<UserRecord> {
    const row = { ...(await this.findById(id))!, ...changes };
    this.rows[this.rows.findIndex((r) => r.id === id)] = row;
    return row;
  }

  async updatePasswordHash(id: number, passwordHash: string): Promise<void> {
    this.hashes.set(id, passwordHash);
  }

  readonly pinHashes = new Map<number, string>();

  async findManagerPinHash(id: number): Promise<string | null> {
    return this.pinHashes.get(id) ?? null;
  }

  async updateManagerPinHash(id: number, pinHash: string): Promise<void> {
    this.pinHashes.set(id, pinHash);
  }
}
