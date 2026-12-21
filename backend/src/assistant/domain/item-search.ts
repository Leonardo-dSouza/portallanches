import { ITEM_SYNONYMS, SEARCH_STOPWORDS } from '../constants/item-synonyms.js';

export type SearchableItem = {
  id: number;
  name: string;
  category: string;
  active: boolean;
};

/** Apelido ensinado pelo dono (`alias` já normalizado por `normalizeSearch`). */
export type ItemAlias = { alias: string; itemIds: number[] };

export type SearchTier =
  'alias' | 'exact' | 'words' | 'category' | 'prefix' | 'none';

export type ItemSearchResult = {
  tier: SearchTier;
  matches: SearchableItem[];
  /** Na camada exata: quantos itens têm todas as palavras e mais alguma ("+42 parecidos"). */
  similarCount: number;
  /** Casaram só pelo começo da palavra ("coca" deixa de fora "Doce Cocada"). */
  leftOut: SearchableItem[];
  /** Nada casou: até 3 itens com alguma palavra da busca ("Não achei; quis dizer…?"). */
  suggestions: SearchableItem[];
};

type Candidate = {
  item: SearchableItem;
  words: string[];
  category: string[];
};

type Layers = {
  sorted: Candidate[];
  exact: Candidate[];
  category: Candidate[];
  whole: Candidate[];
  prefixed: Candidate[];
};

type WordMatch = (query: string, word: string) => boolean;

const MAX_SUGGESTIONS = 3;

// Plural para singular, a primeira regra que casa vale (spec da Etapa 1.5, seção 1). Vale para a busca e para as
// palavras do nome, então "pães" e "Pão" viram os dois "pao".
const PLURAL_RULES: [RegExp, string][] = [
  [/aes$/, 'ao'],
  [/oes$/, 'ao'],
  [/ais$/, 'al'],
  [/([rz])es$/, '$1'],
];

// "xsalada", "xbacon": o x colado vira palavra. Só antes de consoante, para não quebrar "xarope" nem "xícara".
const GLUED_X = /\bx([b-df-hj-np-tv-z][a-z]{3,})\b/g;

function singular(word: string): string {
  if (word.length <= 3) return word;
  const rule = PLURAL_RULES.find(([pattern]) => pattern.test(word));
  if (rule) return word.replace(rule[0], rule[1]);
  const plural = word.endsWith('s') && !word.endsWith('ss');
  return plural ? word.slice(0, -1) : word;
}

function plainText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function applySynonyms(words: string[]): string[] {
  const replaced = Object.entries(ITEM_SYNONYMS).reduce(
    (phrase, [from, to]) => phrase.replaceAll(` ${from} `, ` ${to} `),
    ` ${words.join(' ')} `,
  );
  return replaced.split(' ').filter(Boolean);
}

function searchWords(text: string): string[] {
  const words = plainText(text)
    .replace(GLUED_X, 'x $1')
    .split(' ')
    .filter((word) => word !== '' && !SEARCH_STOPWORDS.has(word))
    .map(singular);
  return applySynonyms(words);
}

/**
 * Forma canônica da busca: sem acento, sem palavras vazias, no singular, com sinônimos. É a chave do apelido.
 *
 * @example normalizeSearch('Pães de Hambúrguer') // 'pao hamburguer'
 */
export function normalizeSearch(text: string): string {
  return searchWords(text).join(' ');
}

/** Palavra inteira; número casa o começo ("500" → "500ml"), mas não outro número ("2" ≠ "200ml"). */
const wholeWord: WordMatch = (query, word) => {
  if (query === word) return true;
  const numeric = /^\d+$/.test(query) && word.startsWith(query);
  return numeric && !/\d/.test(word.charAt(query.length));
};

const wordStart: WordMatch = (query, word) => word.startsWith(query);

function hasAll(query: string[], words: string[], match: WordMatch): boolean {
  return query.every((term) => words.some((word) => match(term, word)));
}

function extraWords(query: string[], words: string[]): number {
  return words.filter((word) => !query.some((term) => wholeWord(term, word)))
    .length;
}

function byCloseness(query: string[]) {
  return (a: Candidate, b: Candidate): number =>
    extraWords(query, a.words) - extraWords(query, b.words) ||
    a.item.name.localeCompare(b.item.name, 'pt-BR');
}

function searchLayers(query: string[], items: readonly SearchableItem[]) {
  const sorted = items
    .map((item) => ({
      item,
      words: searchWords(item.name),
      category: searchWords(item.category),
    }))
    .sort(byCloseness(query));
  const whole = sorted.filter((c) => hasAll(query, c.words, wholeWord));
  return {
    sorted,
    whole,
    exact: whole.filter((c) => extraWords(query, c.words) === 0),
    category: sorted.filter((c) => hasAll(query, c.category, wholeWord)),
    prefixed: sorted.filter(
      (c) => !whole.includes(c) && hasAll(query, c.words, wordStart),
    ),
  } satisfies Layers;
}

// A categoria vem antes de "todas as palavras": "refri" é a categoria Refrigerantes inteira, mesmo que algum item
// tenha "refrigerante" no nome (no catálogo real a busca por palavra achava 1 item; a categoria tem 19).
function pickLayer(layers: Layers): [SearchTier, Candidate[]] | undefined {
  const order: [SearchTier, Candidate[]][] = [
    ['exact', layers.exact],
    ['category', layers.category],
    ['words', layers.whole],
    ['prefix', layers.prefixed],
  ];
  return order.find(([, found]) => found.length > 0);
}

function suggestionsFor(query: string[], sorted: Candidate[]) {
  return sorted
    .filter((c) =>
      query.some((term) => c.words.some((w) => wholeWord(term, w))),
    )
    .slice(0, MAX_SUGGESTIONS)
    .map((c) => c.item);
}

function emptyResult(tier: SearchTier): ItemSearchResult {
  return { tier, matches: [], similarCount: 0, leftOut: [], suggestions: [] };
}

function aliasMatches(
  key: string,
  items: readonly SearchableItem[],
  aliases: readonly ItemAlias[],
): SearchableItem[] {
  const alias = aliases.find((entry) => normalizeSearch(entry.alias) === key);
  if (!alias) return [];
  return items.filter((item) => item.active && alias.itemIds.includes(item.id));
}

function tieredResult(query: string[], items: readonly SearchableItem[]) {
  const layers = searchLayers(query, items);
  const picked = pickLayer(layers);
  if (!picked)
    return {
      ...emptyResult('none'),
      suggestions: suggestionsFor(query, layers.sorted),
    };
  const [tier, chosen] = picked;
  const leftOut = layers.prefixed.filter((c) => !chosen.includes(c));
  return {
    tier,
    matches: chosen.map((c) => c.item),
    similarCount: tier === 'exact' ? layers.whole.length - chosen.length : 0,
    leftOut: leftOut.map((c) => c.item),
    suggestions: [],
  } satisfies ItemSearchResult;
}

/**
 * Análise de nomes em camadas: apelido, exato, categoria, todas as palavras, começo de palavra e, sem nada,
 * sugestões. Serve a produtos e a insumos (quem chama escolhe a lista).
 *
 * @example searchItems('cocas', produtos) // { tier: 'words', matches: [6 Cocas], leftOut: [Doce Cocada], … }
 */
export function searchItems(
  query: string,
  items: readonly SearchableItem[],
  aliases: readonly ItemAlias[] = [],
): ItemSearchResult {
  const words = searchWords(query);
  if (words.length === 0) return emptyResult('none');
  const aliased = aliasMatches(words.join(' '), items, aliases);
  if (aliased.length > 0) return { ...emptyResult('alias'), matches: aliased };
  return tieredResult(words, items);
}
