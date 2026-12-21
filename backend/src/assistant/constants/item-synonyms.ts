// Sinônimos da análise de nomes (chave e valor já normalizados: minúsculas, sem acento, no singular). Lista
// curta de propósito: cresce com o uso real (spec da Etapa 1.5, seção 1); o dono também ensina apelidos por
// clique (`assistant_item_aliases`), que não passam por aqui.
export const ITEM_SYNONYMS: Readonly<Record<string, string>> = {
  refri: 'refrigerante',
  'cachorro quente': 'hot dog',
  dogao: 'hot dog',
  // O dono escreve como fala: "xis bacon" (Etapa 1.6).
  xis: 'x',
};

/** Palavras vazias que saem da busca e do nome antes de comparar. */
export const SEARCH_STOPWORDS: ReadonlySet<string> = new Set([
  'de',
  'da',
  'do',
  'com',
  'e',
]);
