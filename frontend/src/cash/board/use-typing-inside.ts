import { useEffect, useRef, useState, type RefObject } from 'react';

interface TypingInside {
  blockRef: RefObject<HTMLDivElement | null>;
  /** O foco está num campo do bloco. */
  typing: boolean;
  setTyping(on: boolean): void;
}

/**
 * Se o caixa está num campo do bloco. Com o botão do mouse apertado, a mudança espera o soltar:
 * recolher os campos no meio do clique tirava o alvo de baixo do cursor e o clique se perdia.
 *
 * @example const { blockRef, typing } = useTypingInside(); <div ref={blockRef}>…</div>
 */
export function useTypingInside(): TypingInside {
  const blockRef = useRef<HTMLDivElement>(null);
  const [typing, setTyping] = useState(false);
  useEffect(
    () =>
      onFocusSettled(() => {
        const field = document.activeElement;
        const inside = blockRef.current?.contains(field) ?? false;
        setTyping(inside && field instanceof HTMLInputElement);
      }),
    [],
  );
  return { blockRef, typing, setTyping };
}

/** Avisa quando o foco assentou: na hora pelo teclado, ao soltar o botão pelo mouse. */
function onFocusSettled(notify: () => void): () => void {
  let pressed = false;
  const later = () =>
    setTimeout(() => {
      if (!pressed) notify();
    });
  const release = () =>
    setTimeout(() => {
      pressed = false;
      notify();
    });
  return listenAll({
    focusin: later,
    focusout: later,
    pointerdown: () => (pressed = true),
    pointerup: release,
    pointercancel: release,
  });
}

/** Escuta no documento, na captura; devolve a limpeza. */
function listenAll(listeners: Record<string, () => void>): () => void {
  const entries = Object.entries(listeners);
  for (const [name, listener] of entries)
    document.addEventListener(name, listener, true);
  return () => {
    for (const [name, listener] of entries)
      document.removeEventListener(name, listener, true);
  };
}
