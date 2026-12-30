/** Quanto o caixa precisa ficar parado para as colunas mudarem de largura. */
export const SETTLE_MS = 1500;

const ACTIVITY = ['pointermove', 'pointerdown', 'keydown', 'wheel'] as const;

/**
 * Chama `onQuiet` uma vez, depois de `ms` sem mouse nem teclado; devolve a limpeza.
 *
 * @example useEffect(() => whenQuiet(SETTLE_MS, shrink), [shrink])
 */
export function whenQuiet(ms: number, onQuiet: () => void): () => void {
  let timer = setTimeout(onQuiet, ms);
  const restart = () => {
    clearTimeout(timer);
    timer = setTimeout(onQuiet, ms);
  };
  for (const name of ACTIVITY) document.addEventListener(name, restart, true);
  return () => {
    clearTimeout(timer);
    for (const name of ACTIVITY)
      document.removeEventListener(name, restart, true);
  };
}
