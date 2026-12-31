// Sugestão de insumo para a descrição da nota, sem IA (2026-12-30). A busca do assistente exige todas as palavras do
// texto no nome, e a descrição do mercado tem marca, medida e abreviação de sobra. Medido nas 243 ligações do dev: o
// certo quase sempre está na lista, mas a melhor sugestão erra 1 em 10. Por isso ela só sugere: quem liga é a pessoa.
import { fromMilli, normalizeDecimal, toMilli } from '../common/quantity.js';

export interface KnownSupply {
  id: number;
  name: string;
  /** Produtos de nota já ligados a ele. */
  knownAs: readonly string[];
}

interface Candidate {
  id: number;
  names: string[][];
}

const FILLERS = new Set('de da do com sem c s p e un und unid'.split(' '));
/** Abreviação do mercado ("GUARD") só vale pelo começo da palavra a partir daqui. */
const MIN_PREFIX = 4;
const MAX_GUESSES = 3;

const plain = (text: string): string =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/(\d)\s*(?:litros?|lts?|l)(?![a-z])/g, '$1l')
    .replace(/(\d)\s+(ml|kg|g)(?![a-z])/g, '$1$2');

function wordsOf(text: string): string[] {
  const words = plain(text)
    .split(/[^a-z0-9]+/)
    .filter((word) => word !== '' && !FILLERS.has(word))
    .map((word) => (word.length > 3 ? word.replace(/s$/, '') : word));
  return [...new Set(words)];
}

function isSameWord(a: string, b: string): boolean {
  if (a === b) return true;
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  return short.length >= MIN_PREFIX && long.startsWith(short);
}

type Weight = (word: string) => number;

/** Palavra que está em muitos nomes ("copo") diz menos do que a que está em um só. */
function weightsOf(candidates: readonly Candidate[]): Weight {
  const uses = new Map<string, number>();
  for (const { names } of candidates)
    for (const word of new Set(names.flat()))
      uses.set(word, (uses.get(word) ?? 0) + 1);
  return (word) => Math.log(1 + candidates.length / (uses.get(word) ?? 1));
}

const sum = (words: readonly string[], weight: Weight): number =>
  words.reduce((total, word) => total + weight(word), 0);

function sharedPart(
  words: readonly string[],
  others: readonly string[],
  weight: Weight,
): number {
  const shared = words.filter((word) =>
    others.some((other) => isSameWord(word, other)),
  );
  return shared.length === 0 ? 0 : sum(shared, weight) / sum(words, weight);
}

const likeness = (
  wanted: readonly string[],
  name: readonly string[],
  weight: Weight,
): number =>
  sharedPart(name, wanted, weight) + sharedPart(wanted, name, weight);

/**
 * Os insumos mais parecidos com a descrição, do mais para o menos; vazio quando nenhuma palavra bate.
 *
 * @example suggestSupplies('COPO 500ML LISO 50UN', [{ id: 2, name: 'Copo 500ml', knownAs: [] }], 7) // [2]
 */
export function suggestSupplies(
  description: string,
  supplies: readonly KnownSupply[],
  limit: number,
): number[] {
  const wanted = wordsOf(description);
  const candidates = supplies.map(({ id, name, knownAs }) => ({
    id,
    names: [name, ...knownAs].map(wordsOf),
  }));
  const weight = weightsOf(candidates);
  return candidates
    .map(({ id, names }) => ({
      id,
      score: Math.max(...names.map((name) => likeness(wanted, name, weight))),
    }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ id }) => id);
}

const JOINERS = new Set(['de', 'da', 'do']);

const nameWords = (text: string): string[] =>
  plain(text)
    .split(/[^a-z0-9]+/)
    .filter((word) => word !== '' && !JOINERS.has(word));

/**
 * Os insumos que a pessoa pode ter escrito: todas as palavras dela estão no nome. O nome exato vem sozinho. "com" e
 * "sem" contam aqui: água com gás não é água sem gás.
 *
 * @example suppliesNamed('coca 2 litros', [{ id: 5, name: 'Coca 2L' }]) // [5]
 */
export function suppliesNamed(
  text: string,
  supplies: readonly Pick<KnownSupply, 'id' | 'name'>[],
): number[] {
  const typed = nameWords(text);
  if (typed.length === 0) return [];
  const named = supplies.map(({ id, name }) => ({
    id,
    words: nameWords(name),
  }));
  const exact = named.find(({ words }) => words.join(' ') === typed.join(' '));
  if (exact) return [exact.id];
  return named
    .filter(({ words }) =>
      typed.every((word) => words.some((other) => isSameWord(word, other))),
    )
    .map(({ id }) => id);
}

const COUNT = /(\d{1,4})\s*(?:unidades?|unid|und|un)(?![a-z])/;
const PACK_OF = /(?<![a-z])c\/\s*(\d{1,4})(?![\d.,]|\s*(?:ml|l|kg|g)(?![a-z]))/;
const MEASURES: Readonly<Record<string, { whole: RegExp; small: RegExp }>> = {
  kg: {
    whole: /(\d{1,3}(?:[.,]\d{1,3})?)\s*kg(?![a-z])/,
    small: /(\d{1,5})\s*(?:gr|g)(?![a-z])/,
  },
  L: {
    whole: /(\d{1,3}(?:[.,]\d{1,3})?)\s*(?:litros?|lts?|l)(?![a-z])/,
    small: /(\d{1,5})\s*ml(?![a-z])/,
  },
};

/** Quanto a descrição diz que vem, na unidade de contagem; nulo se ela não diz. */
function writtenAmount(description: string, countUnit: string): string | null {
  const text = description.toLowerCase();
  const measure = MEASURES[countUnit];
  if (!measure) return (COUNT.exec(text) ?? PACK_OF.exec(text))?.[1] ?? null;
  const whole = measure.whole.exec(text)?.[1];
  if (whole) return whole.replace(',', '.');
  const small = measure.small.exec(text)?.[1];
  return small ? fromMilli(Number(small)) : null;
}

/**
 * Palpites de quanto vem em cada unidade da linha: o que a descrição diz, as embalagens do cadastro e 1. Até 3.
 *
 * @example packageGuesses('COPO 500ML 50UN', { countUnit: 'un', packages: [] }) // ['50', '1']
 */
export function packageGuesses(
  description: string,
  supply: { countUnit: string; packages: readonly { quantity: string }[] },
): string[] {
  const written = writtenAmount(description, supply.countUnit);
  const known = [written, ...supply.packages.map(({ quantity }) => quantity)]
    .map((quantity) => quantity && normalizeDecimal(quantity, 3))
    .filter((quantity): quantity is string => Boolean(quantity))
    .filter((quantity) => toMilli(quantity) > 0 && quantity !== '1');
  return [...new Set(known)].slice(0, MAX_GUESSES - 1).concat('1');
}
