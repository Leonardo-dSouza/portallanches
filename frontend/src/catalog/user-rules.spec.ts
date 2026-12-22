import type { UserSummary } from '../api/password-api';
import { canManage, roleLabel, rolesToCreate } from './user-rules';

const user = (id: number, extra: Partial<UserSummary> = {}): UserSummary => ({
  id,
  name: `u${id}`,
  username: `u${id}`,
  role: 'ADMIN',
  superAdmin: false,
  active: true,
  ...extra,
});
const BOSS = user(1, { superAdmin: true });
const ANA = user(3);
const CASHIER = user(2, { role: 'CAIXA' });

describe('regras da aba Usuários', () => {
  it('o super admin cuida de todos; o admin, do caixa e de si', () => {
    expect([BOSS, ANA, CASHIER].map((it) => canManage(BOSS, it))).toEqual([
      true,
      true,
      true,
    ]);
    expect(
      [BOSS, user(4), ANA, CASHIER].map((it) => canManage(ANA, it)),
    ).toEqual([false, false, true, true]);
    expect(canManage(undefined, CASHIER)).toBe(false);
  });

  it('só o super admin cria admin', () => {
    expect(rolesToCreate(BOSS)).toEqual(['ADMIN', 'CAIXA']);
    expect(rolesToCreate(ANA)).toEqual(['CAIXA']);
  });

  it('nome de cada perfil', () => {
    expect([BOSS, ANA, CASHIER].map(roleLabel)).toEqual([
      'Super admin',
      'Admin',
      'Caixa',
    ]);
  });
});
