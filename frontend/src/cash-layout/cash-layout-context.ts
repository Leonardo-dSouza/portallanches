import { createContext, useContext } from 'react';

/**
 * `board` = o Quadro e as abas dele, o layout do PC. `classic` = a lista com a comanda ao lado, de
 * antes de 2026-12-23: arquivado no PC em 2026-12-29 (pedido do dono), segue no celular e na janela
 * estreita, e segura o Caixa se o outro quebrar.
 */
export type CashLayout = 'classic' | 'board';

export interface CashLayoutState {
  layout: CashLayout;
  /** O Quadro quebrou: usa o antigo até recarregar a página. */
  fallBack(): void;
}

/** Sem provider (telas soltas e testes de antes de 2026-12-23): o layout antigo. */
export const CashLayoutContext = createContext<CashLayoutState>({
  layout: 'classic',
  fallBack: () => undefined,
});

/** @example const { layout } = useCashLayout(); */
export function useCashLayout(): CashLayoutState {
  return useContext(CashLayoutContext);
}
