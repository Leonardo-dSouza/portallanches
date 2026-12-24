import { createContext, useContext, useEffect, useId, useState } from 'react';
import type { CashLayout } from './cash-layout-choice';

export interface CashLayoutState {
  layout: CashLayout;
  /** Janela larga o bastante para o layout novo; sem isso a tecla nem aparece. */
  available: boolean;
  choose(layout: CashLayout): void;
  /** Algum formulário aberto tem coisa digitada que a troca apagaria. */
  hasDraft(): boolean;
  reportDraft(key: string, on: boolean): void;
}

/** Sem provider (telas soltas e testes de antes de 2026-12-23): o layout antigo, sem tecla. */
export const CashLayoutContext = createContext<CashLayoutState>({
  layout: 'classic',
  available: false,
  choose: () => undefined,
  hasDraft: () => false,
  reportDraft: () => undefined,
});

/** @example const { layout, choose } = useCashLayout(); */
export function useCashLayout(): CashLayoutState {
  return useContext(CashLayoutContext);
}

/**
 * O formulário avisa que está pela metade; ao desmontar, deixa de contar.
 *
 * @example useReportDraft(useChangedSinceOpen({ values, lines }) || text !== '');
 */
export function useReportDraft(on: boolean): void {
  const { reportDraft } = useCashLayout();
  const key = useId();
  useEffect(() => {
    reportDraft(key, on);
    return () => reportDraft(key, false);
  }, [reportDraft, key, on]);
}

/**
 * Se o conteúdo de um formulário está diferente de quando ele abriu (pedido novo: vazio; edição:
 * como estava salvo). Desfazer o que foi digitado volta a `false`.
 *
 * @example const dirty = useChangedSinceOpen({ values: form.values, lines: form.items.lines });
 */
export function useChangedSinceOpen(content: unknown): boolean {
  const current = JSON.stringify(content);
  const [opened] = useState(current);
  return current !== opened;
}
