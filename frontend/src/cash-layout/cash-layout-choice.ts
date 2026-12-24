/** `classic` = a tela de sempre; `board` = as abas Novo pedido e Quadro (2026-12-23). */
export type CashLayout = 'classic' | 'board';

/** O pedaço do `localStorage` que a escolha usa (injetável nos testes). */
export interface CashLayoutStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** A escolha vale por computador: a mesma conta abre no celular e no PC da loja. */
const STORAGE_KEY = 'portallanches.caixa.layout';
const STORED: Readonly<Record<CashLayout, string>> = {
  classic: 'antigo',
  board: 'novo',
};

/** @example readCashLayout(window.localStorage) // 'classic' em quem nunca escolheu */
export function readCashLayout(storage: CashLayoutStorage): CashLayout {
  try {
    return storage.getItem(STORAGE_KEY) === STORED.board ? 'board' : 'classic';
  } catch {
    return 'classic';
  }
}

/** @example writeCashLayout(window.localStorage, 'board') */
export function writeCashLayout(
  storage: CashLayoutStorage,
  layout: CashLayout,
): void {
  try {
    storage.setItem(STORAGE_KEY, STORED[layout]);
  } catch {
    // Navegador que recusa: a escolha vale até recarregar a página.
  }
}
