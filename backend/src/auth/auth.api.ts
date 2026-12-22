// Contrato público da autenticação (Bloco 6 da refatoração, 2026-12-14): o que outro módulo pode ler daqui.
// O repositório de usuários fica interno; a tela de Senhas (src/users) só precisa dos códigos do gerente
// dos admins, e o bot do WhatsApp (2026-12-22), de saber se um login é um ADMIN ativo. As duas portas abaixo o
// AuthModule liga ao mesmo repositório.
import type { SessionUser } from './session-user.js';

/** O código do gerente (hash) de um admin, para a trava dizer quem liberou. */
export interface AdminPin {
  userId: number;
  pinHash: string;
}

export const ADMIN_PIN_READER = Symbol('ADMIN_PIN_READER');

/** Códigos do gerente dos ADMIN ativos que já cadastraram um (2026-11-15, S-04). */
export interface AdminPinReader {
  listActiveAdminPins(): Promise<AdminPin[]>;
}

export const ACTIVE_ADMIN_READER = Symbol('ACTIVE_ADMIN_READER');

/** O ADMIN ativo com esse login; nulo para CAIXA, desativado ou inexistente. */
export interface ActiveAdminReader {
  findActiveAdmin(username: string): Promise<SessionUser | null>;
}
