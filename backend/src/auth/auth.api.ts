// Contrato público da autenticação (Bloco 6 da refatoração, 2026-12-14): o que outro módulo pode ler daqui.
// O repositório de usuários fica interno; a tela de Senhas (src/users) só precisa dos códigos do gerente
// dos admins, pela porta abaixo, que o AuthModule liga ao mesmo repositório.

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
