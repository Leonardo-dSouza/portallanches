import type { UserSummary } from '../api/password-api';
import type { UserRole } from '../api/types';

/** @example roleLabel({ role: 'ADMIN', superAdmin: true }) // 'Super admin' */
export function roleLabel(
  user: Pick<UserSummary, 'role' | 'superAdmin'>,
): string {
  if (user.superAdmin) return 'Super admin';
  return user.role === 'ADMIN' ? 'Admin' : 'Caixa';
}

/**
 * A mesma regra do backend (`users.service.ts`): o super admin cuida de todos; o admin, do caixa e do próprio nome.
 *
 * @example canManage(ana, caixa) // true
 */
export function canManage(
  me: UserSummary | undefined,
  target: UserSummary,
): boolean {
  if (!me) return false;
  return me.superAdmin || me.id === target.id || target.role === 'CAIXA';
}

/** Perfis que o usuário logado pode criar, o mais comum primeiro. */
export function rolesToCreate(me: UserSummary | undefined): UserRole[] {
  return me?.superAdmin ? ['ADMIN', 'CAIXA'] : ['CAIXA'];
}
