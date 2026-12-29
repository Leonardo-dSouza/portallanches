import { useMemo, useRef } from 'react';

/** Quanto as teclas de etapa ficam sem responder depois de a tela mudar debaixo do mouse. */
export const STEP_LOCK_MS = 600;

export interface StepLock {
  isLocked(): boolean;
  hold(): void;
}

const systemNow = () => Date.now();

/**
 * Trava curta contra o segundo clique de um clique duplo (2026-12-28): o cartão vizinho sobe para o
 * lugar do que saiu e, na Lista, a tecla vira Desfazer.
 *
 * @example const lock = useStepLock(); if (!lock.isLocked()) { lock.hold(); advance(order); }
 */
export function useStepLock(ms = STEP_LOCK_MS, now = systemNow): StepLock {
  const since = useRef<number | null>(null);
  return useMemo(
    () => ({
      isLocked: () => {
        if (since.current === null) return false;
        const elapsed = now() - since.current;
        // Negativo: o relógio do PC foi acertado para trás; não pode travar por horas.
        return elapsed >= 0 && elapsed < ms;
      },
      hold: () => {
        since.current = now();
      },
    }),
    [ms, now],
  );
}
