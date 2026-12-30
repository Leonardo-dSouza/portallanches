import { createContext, useContext, useLayoutEffect } from 'react';

type SetOwnBar = (own: boolean) => void;

/** Sem a moldura (telas soltas e testes), ninguém esconde nada. */
export const ShellBarContext = createContext<SetOwnBar>(() => undefined);

/**
 * A tela traz a própria navegação (`ShellCorner`) e a barra de cima sai enquanto ela está montada.
 * Se a tela quebrar, ela desmonta e a barra volta sozinha, com o Sair e a troca de layout.
 *
 * @example useOwnShellBar();
 */
export function useOwnShellBar(): void {
  const setOwnBar = useContext(ShellBarContext);
  // Antes de pintar: com `useEffect` a barra piscava a cada abertura do Caixa.
  useLayoutEffect(() => {
    setOwnBar(true);
    return () => setOwnBar(false);
  }, [setOwnBar]);
}
