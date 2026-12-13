import { useState } from 'react';
import type { CashApi } from '../api/cash-api';
import type { InvoiceStockCandidate } from '../api/invoice-types';
import type { Expense } from '../api/types';
import type { InvoiceDraft } from './expense-invoice-draft';

/**
 * Itens da nota que podem entrar no estoque: os da prévia na nota lida e, na nota mantida de
 * um gasto salvo sem estoque, os buscados pela tecla "Lançar no estoque" (2026-12-04). Os
 * marcados como fora ficam de fora.
 *
 * @example stockCandidatesOf(draft, null) // [] na nota mantida antes de buscar
 */
export function stockCandidatesOf(
  draft: InvoiceDraft,
  keptCandidates: InvoiceStockCandidate[] | null,
): InvoiceStockCandidate[] {
  if (draft.kind === 'read') {
    const outside = new Set(draft.outside.positions);
    return (draft.preview.stockCandidates ?? []).filter(
      (c) => !outside.has(c.position),
    );
  }
  if (draft.kind !== 'kept' || !keptCandidates) return [];
  const outside = new Set(draft.outside?.positions ?? []);
  return keptCandidates.filter((c) => !outside.has(c.position));
}

/** A nota mantida que ainda não entrou no estoque: só nela cabe "Lançar no estoque". */
export function canEnterKeptInvoice(draft: InvoiceDraft): boolean {
  return draft.kind === 'kept' && !draft.summary.stockEnteredAt;
}

export interface KeptInvoiceStock {
  /** null até o caixa pedir; depois, a lista (vazia se nenhum item controla estoque). */
  candidates: InvoiceStockCandidate[] | null;
  loading: boolean;
  error: string | null;
  load(): Promise<InvoiceStockCandidate[] | null>;
}

interface FoundCandidates {
  expenseId: number;
  candidates: InvoiceStockCandidate[] | null;
  error: string | null;
}

/** A lista do gasto, ou a mensagem da falha (nunca lança). */
async function fetchCandidates(
  cash: CashApi,
  expenseId: number,
): Promise<FoundCandidates> {
  try {
    const candidates = await cash.listInvoiceStockCandidates(expenseId);
    return { expenseId, candidates, error: null };
  } catch (cause) {
    const error = cause instanceof Error ? cause.message : String(cause);
    return { expenseId, candidates: null, error };
  }
}

/**
 * Busca, só ao clicar, os itens da nota do gasto em edição que podem entrar no estoque.
 *
 * @example const kept = useKeptInvoiceStock(cash, editing); await kept.load();
 */
export function useKeptInvoiceStock(
  cash: CashApi,
  editing: Expense | null,
): KeptInvoiceStock {
  // Guardado com o id do gasto: trocar de gasto em edição volta a "não buscado" sem efeito.
  const [found, setFound] = useState<FoundCandidates | null>(null);
  const [loading, setLoading] = useState(false);
  const editingId = editing?.id ?? null;
  const current = found?.expenseId === editingId ? found : null;

  const load = async () => {
    if (editingId === null) return null;
    setLoading(true);
    const result = await fetchCandidates(cash, editingId);
    setFound(result);
    setLoading(false);
    return result.candidates;
  };
  return {
    candidates: current?.candidates ?? null,
    loading,
    error: current?.error ?? null,
    load,
  };
}
