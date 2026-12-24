import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  readCashLayout,
  writeCashLayout,
  type CashLayout,
  type CashLayoutStorage,
} from './cash-layout-choice';
import { CashLayoutContext, type CashLayoutState } from './cash-layout-context';

/** O layout novo foi desenhado para telas a partir de 1024 px. */
const BOARD_QUERY = '(min-width: 64rem)';

/** `localStorage`, ou nada se o navegador recusar até o acesso a ele. */
function browserStorage(): CashLayoutStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Sem `matchMedia` (jsdom), conta como larga. */
function fitsBoard(matchMediaFn?: (query: string) => MediaQueryList): boolean {
  const match = matchMediaFn ?? window.matchMedia?.bind(window);
  return match ? match(BOARD_QUERY).matches : true;
}

function useChosenLayout() {
  const [storage] = useState(browserStorage);
  const [chosen, setChosen] = useState<CashLayout>(() =>
    storage ? readCashLayout(storage) : 'classic',
  );
  const choose = useCallback(
    (next: CashLayout) => {
      setChosen(next);
      if (storage) writeCashLayout(storage, next);
    },
    [storage],
  );
  return { chosen, choose };
}

/** Quem está pela metade; numa ref porque só a tecla pergunta, no clique. */
function useDraftRegister(): Pick<CashLayoutState, 'hasDraft' | 'reportDraft'> {
  const drafts = useRef(new Set<string>());
  const hasDraft = useCallback(() => drafts.current.size > 0, []);
  const reportDraft = useCallback((key: string, on: boolean) => {
    if (on) drafts.current.add(key);
    else drafts.current.delete(key);
  }, []);
  return { hasDraft, reportDraft };
}

interface CashLayoutProviderProps {
  children: ReactNode;
  /** Substitui `window.matchMedia` nos testes. */
  matchMediaFn?: (query: string) => MediaQueryList;
}

/**
 * Qual layout do Caixa vale neste computador. A largura é lida uma vez, ao abrir: se mudasse ao
 * vivo, redimensionar a janela trocaria a tela e apagaria o pedido digitado.
 *
 * @example <CashLayoutProvider><LayoutSwitch />…</CashLayoutProvider>
 */
export function CashLayoutProvider({
  children,
  matchMediaFn,
}: CashLayoutProviderProps) {
  const [available] = useState(() => fitsBoard(matchMediaFn));
  const { chosen, choose } = useChosenLayout();
  const { hasDraft, reportDraft } = useDraftRegister();
  const layout: CashLayout = available ? chosen : 'classic';
  const value = useMemo(
    () => ({ layout, available, choose, hasDraft, reportDraft }),
    [layout, available, choose, hasDraft, reportDraft],
  );
  return (
    <CashLayoutContext.Provider value={value}>
      {children}
    </CashLayoutContext.Provider>
  );
}
