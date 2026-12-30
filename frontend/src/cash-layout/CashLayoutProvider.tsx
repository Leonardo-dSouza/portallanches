import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { CashLayoutContext, type CashLayoutState } from './cash-layout-context';

/** O Quadro foi desenhado para telas a partir de 1024 px. */
const BOARD_QUERY = '(min-width: 64rem)';

/** Sem `matchMedia` (jsdom), conta como larga. */
function fitsBoard(matchMediaFn?: (query: string) => MediaQueryList): boolean {
  const match = matchMediaFn ?? window.matchMedia?.bind(window);
  return match ? match(BOARD_QUERY).matches : true;
}

interface CashLayoutProviderProps {
  children: ReactNode;
  /** Substitui `window.matchMedia` nos testes. */
  matchMediaFn?: (query: string) => MediaQueryList;
}

/**
 * Qual layout do Caixa vale nesta janela. A largura é lida uma vez, ao abrir: se mudasse ao vivo,
 * redimensionar a janela trocaria a tela e apagaria o pedido digitado.
 *
 * @example <CashLayoutProvider><Outlet /></CashLayoutProvider>
 */
export function CashLayoutProvider({
  children,
  matchMediaFn,
}: CashLayoutProviderProps) {
  const [fits] = useState(() => fitsBoard(matchMediaFn));
  // Não grava: recarregar a página tenta o Quadro de novo, sem deixar o PC preso no antigo.
  const [broken, setBroken] = useState(false);
  const fallBack = useCallback(() => setBroken(true), []);
  const layout = fits && !broken ? 'board' : 'classic';
  const value = useMemo<CashLayoutState>(
    () => ({ layout, fallBack }),
    [layout, fallBack],
  );
  return (
    <CashLayoutContext.Provider value={value}>
      {children}
    </CashLayoutContext.Provider>
  );
}
