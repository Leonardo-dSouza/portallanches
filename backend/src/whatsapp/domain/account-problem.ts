// Conta bloqueada (131031), pagamento (131042) e restrição por política (368): só se resolvem no painel da Meta.
const ACCOUNT_PROBLEMS = new Set([131031, 131042, 368]);

/**
 * Se o código da Meta é da conta, e não da mensagem.
 *
 * @example isAccountProblem(131042) // true
 */
export const isAccountProblem = (code: number): boolean =>
  ACCOUNT_PROBLEMS.has(code);
