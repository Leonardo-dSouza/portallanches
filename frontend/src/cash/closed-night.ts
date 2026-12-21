import type { CashApi } from '../api/cash-api';
import type { Closing } from '../api/types';

/**
 * A data a fixar na tela depois de fechar a noite em andamento, ou `null` para seguir ao vivo.
 * De madrugada, o servidor troca a noite recém-fechada pela nova (`currentNight()` do backend,
 * antes das 6h); sem fixar, a Conferência sumiria (regressão 2026-12-21). Se a consulta falha,
 * devolve `null` e a tela só recarrega: nunca rejeita.
 *
 * @example await closedNightToKeep(cash, closed) // '2026-12-20' à 00h36 de 21/12
 */
export async function closedNightToKeep(
  cash: Pick<CashApi, 'closingToday'>,
  closed: Closing,
): Promise<string | null> {
  try {
    const current = await cash.closingToday();
    return current.businessDate === closed.businessDate
      ? null
      : closed.businessDate;
  } catch {
    return null;
  }
}
