import { createContext, useContext, useLayoutEffect } from 'react';
import { useAuth } from '../auth/auth-context';
import { useCashLayout } from '../cash-layout/cash-layout-context';

type SetOwnBar = (own: boolean) => void;

/** Sem a moldura (telas soltas e testes), ninguém esconde nada. */
export const ShellBarContext = createContext<SetOwnBar>(() => undefined);

/**
 * O caixa só tem duas telas: no layout novo, uma tecla que alterna Caixa e Estoque substitui a barra
 * de cima. O admin tem sete e fica sempre com a barra (2026-12-29, pedido do dono).
 *
 * @example if (!useSwapKey()) return null;
 */
export function useSwapKey(): boolean {
  const { user } = useAuth();
  const { layout } = useCashLayout();
  return user?.role === 'CAIXA' && layout === 'board';
}

/**
 * A tela traz a tecla que alterna (`ShellCorner`) e a barra de cima sai enquanto ela está montada;
 * devolve se a barra saiu. Se a tela quebrar, ela desmonta e a barra volta sozinha, com o Sair e a
 * troca de layout.
 *
 * @example const ownBar = useOwnShellBar();
 */
export function useOwnShellBar(): boolean {
  const setOwnBar = useContext(ShellBarContext);
  const own = useSwapKey();
  // Antes de pintar: com `useEffect` a barra piscava a cada abertura do Caixa.
  useLayoutEffect(() => {
    setOwnBar(own);
    return () => setOwnBar(false);
  }, [setOwnBar, own]);
  return own;
}
