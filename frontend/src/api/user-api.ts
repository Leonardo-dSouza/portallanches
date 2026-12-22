import type { ApiClient } from './api-client';
import type { UserSummary } from './password-api';
import type { UserRole } from './types';

export interface NewUser {
  name: string;
  username: string;
  password: string;
  role: UserRole;
}

export type UserChanges = Pick<UserSummary, 'name' | 'role' | 'active'>;

/** Logins do sistema (2026-12-22). Mexer em admin é só do super admin: o backend recusa os outros com 403. */
export interface UserApi {
  createUser(user: NewUser): Promise<UserSummary>;
  updateUser(id: number, changes: UserChanges): Promise<UserSummary>;
}

/** @example await createUserApi(api).updateUser(3, { name: 'Ana', role: 'ADMIN', active: false }); */
export function createUserApi(api: ApiClient): UserApi {
  return {
    createUser: (user) => api.request('POST', '/users', { ...user }),
    updateUser: (id, changes) =>
      api.request('PUT', `/users/${id}`, { ...changes }),
  };
}
