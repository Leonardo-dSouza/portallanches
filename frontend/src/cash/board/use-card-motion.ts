import { useLayoutEffect, useRef, type RefObject } from 'react';

// Curva que sai rápido e assenta: a tela já responde quando o olho chega.
const EASING = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
const SLIDE_MS = 180;
const ARRIVE_MS = 220;

interface Spot {
  left: number;
  top: number;
  width: number;
}

/** O lugar de cada cartão dentro da coluna (a rolagem e uma animação em curso não contam). */
function spotsOf(grid: HTMLElement): Map<HTMLElement, Spot> {
  const cards = [...grid.children] as HTMLElement[];
  return new Map(
    cards.map((card) => [
      card,
      {
        left: card.offsetLeft - grid.offsetLeft,
        top: card.offsetTop - grid.offsetTop,
        width: card.offsetWidth,
      },
    ]),
  );
}

function moveCard(card: HTMLElement, now: Spot, before: Spot | undefined) {
  if (!before) {
    card.animate(
      { opacity: [0, 1], transform: ['translateY(8px)', 'none'] },
      { duration: ARRIVE_MS, easing: EASING },
    );
    return;
  }
  const [x, y] = [before.left - now.left, before.top - now.top];
  // Largura nova = a coluna abriu ou recolheu: tudo muda de lugar junto e deslizar só confunde.
  if (before.width !== now.width || (x === 0 && y === 0)) return;
  card.animate(
    { transform: [`translate(${x}px, ${y}px)`, 'none'] },
    { duration: SLIDE_MS, easing: EASING },
  );
}

type Spots = Map<HTMLElement, Spot>;

/** Alguém entrou ou saiu? Só altura diferente (a fonte que carregou, um item a mais) não anima. */
function cardsChanged(before: Spots, now: Spots): boolean {
  return (
    before.size !== now.size ||
    [...now.keys()].some((card) => !before.has(card))
  );
}

/** O jsdom não anima, e quem pediu menos movimento no sistema vê a troca na hora. */
function canAnimate(grid: HTMLElement): boolean {
  if (typeof grid.animate !== 'function') return false;
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Os cartões da coluna deslizam para o lugar novo quando um sai, e o pedido novo entra suave
 * (2026-12-29): no salto, o caixa perdia de vista o pedido que estava lendo. Ao abrir o Quadro nada
 * se mexe.
 *
 * @example const grid = useRef<HTMLDivElement>(null); useCardMotion(grid);
 */
export function useCardMotion(grid: RefObject<HTMLElement | null>): void {
  const last = useRef<Spots | null>(null);
  // Sem dependências: mede a cada desenho, para o próximo deslize sair do lugar certo.
  useLayoutEffect(() => {
    if (!grid.current) return;
    const before = last.current;
    const spots = spotsOf(grid.current);
    last.current = spots;
    if (!before || !cardsChanged(before, spots)) return;
    if (!canAnimate(grid.current)) return;
    for (const [card, spot] of spots) moveCard(card, spot, before.get(card));
  });
}
