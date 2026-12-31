// Botão e lista de conversa, iguais para o lançamento e para a nota (2026-12-31). Os limites são da Meta.
const TITLE_MAX = 24;
const BUTTON_MAX = 20;
const DESCRIPTION_MAX = 72;

export interface ChatChoice {
  /** Diz a ação, o rascunho e a versão dele: o de um resumo antigo não grava. */
  id: string;
  title: string;
  description?: string;
}

/** Até 10 linhas somando as seções. */
export interface ChatList {
  button: string;
  sections: { title?: string; rows: ChatChoice[] }[];
}

const cut = (text: string, max: number): string =>
  text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;

/**
 * Linha de lista; o nome que não cabe no título vai inteiro na descrição.
 *
 * @example listRow('nota:insumo:5:2:7', 'Gelo') // { id: 'nota:insumo:5:2:7', title: 'Gelo' }
 */
export function listRow(id: string, name: string): ChatChoice {
  const title = cut(name, TITLE_MAX);
  if (title === name) return { id, title };
  return { id, title, description: cut(name, DESCRIPTION_MAX) };
}

/**
 * @example choiceButton('acao:lugar:5:2:Mercado', 'Mercado') // { id: 'acao:lugar:5:2:Mercado', title: 'Mercado' }
 */
export const choiceButton = (id: string, title: string): ChatChoice => ({
  id,
  title: cut(title, BUTTON_MAX),
});
