import type { ActiveAdminReader, AdminPinReader } from './auth.api.js';
import { UserRole } from './session-user.js';

export const USER_REPOSITORY = Symbol('USER_REPOSITORY');

export interface StoredUser {
  id: number;
  name: string;
  role: UserRole;
  passwordHash: string;
}

/** Acesso a usuários que a autenticação precisa; implementado sobre o Prisma. */
export interface UserRepository extends AdminPinReader, ActiveAdminReader {
  findActiveByUsername(username: string): Promise<StoredUser | null>;
}
