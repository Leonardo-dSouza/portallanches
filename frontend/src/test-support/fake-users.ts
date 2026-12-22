import { ApiError, type HttpMethod } from '../api/api-client';
import type { UserSummary } from '../api/password-api';

/** Os usuários do fake, a senha atual do admin e o código do gerente. */
export interface FakeUserStore {
  users: UserSummary[];
  adminPassword: string;
  managerPin?: string | null;
}

export const FAKE_USERS: UserSummary[] = [
  {
    id: 1,
    name: 'Admin',
    username: 'admin',
    role: 'ADMIN',
    superAdmin: true,
    active: true,
  },
  {
    id: 2,
    name: 'Caixa',
    username: 'caixa',
    role: 'CAIXA',
    superAdmin: false,
    active: true,
  },
];

function validateManagerPin(pin: unknown): string {
  const value = String(pin ?? '');
  if (!/^\d{6}$/.test(value)) {
    throw new ApiError(
      400,
      'Código do gerente inválido: esperado exatamente 6 números',
    );
  }
  if (value === '123456' || value === '654321' || /^(\d)\1{5}$/.test(value)) {
    throw new ApiError(
      400,
      'Código do gerente óbvio: evite sequências ou números repetidos',
    );
  }
  return value;
}

function fakeManagerPinRoute(
  store: FakeUserStore,
  method: HttpMethod,
  body: Record<string, unknown>,
): unknown {
  if (method === 'GET') return { configured: Boolean(store.managerPin) };
  if (method === 'PUT') {
    if (body.currentPassword !== store.adminPassword) {
      throw new ApiError(
        401,
        'Senha atual incorreta: esperado o valor de "currentPassword"',
      );
    }
    store.managerPin = validateManagerPin(body.pin);
    return undefined;
  }
  return undefined;
}

function fakeCreateUser(
  store: FakeUserStore,
  { password: _password, ...fields }: Record<string, unknown>,
): UserSummary {
  const user = {
    ...(fields as Pick<UserSummary, 'name' | 'username' | 'role'>),
    id: store.users.length + 1,
    superAdmin: false,
    active: true,
  };
  store.users = [...store.users, user];
  return user;
}

function fakeUpdateUser(
  store: FakeUserStore,
  path: string,
  changes: Record<string, unknown>,
): UserSummary | undefined {
  const id = Number(path.split('/').at(-1));
  store.users = store.users.map((user) =>
    user.id === id ? { ...user, ...changes } : user,
  );
  return store.users.find((user) => user.id === id);
}

/**
 * Rotas de usuários e senhas como o backend (2026-11-15):
 * `GET / POST /users`, `PUT /users/:id`, `POST /users/me/password`, `POST /users/:id/password`,
 * e `GET / PUT /users/me/manager-pin`.
 *
 * @example fakeUsersRoute(api, 'GET', '/users/me/manager-pin', {})
 */
export function fakeUsersRoute(
  store: FakeUserStore,
  method: HttpMethod,
  path: string,
  body: Record<string, unknown>,
): unknown {
  if (path === '/users/me/manager-pin') {
    return fakeManagerPinRoute(store, method, body);
  }
  if (method === 'GET') return store.users;
  if (method === 'PUT') return fakeUpdateUser(store, path, body);
  if (path === '/users') return fakeCreateUser(store, body);
  if (path !== '/users/me/password') return undefined;
  if (body.currentPassword !== store.adminPassword) {
    throw new ApiError(
      401,
      'Senha atual incorreta: esperado o valor de "currentPassword"',
    );
  }
  store.adminPassword = String(body.newPassword);
  return undefined;
}
