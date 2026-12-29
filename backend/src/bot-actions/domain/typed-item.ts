import { TYPED_MONEY, typedMoney } from '../../common/typed-money.js';

// Um item escrito à mão: "2 caixas refrigerante 2 l 90". Separa a quantidade, o nome e o valor.

/** Um item como foi escrito; a quantidade só vale se ele for um insumo. */
export interface TypedItem {
  typed: string;
  name: string;
  quantity: string | null;
  unit: string | null;
}

/** Medida ou embalagem depois do número: "2 caixas", "2L". Número assim nunca é valor. */
export const UNIT_WORDS =
  'un|unid|unids|unidades?|und|unds|kg|kgs|quilos?|kilos?|g|gr|gramas?|l|lt|lts|litros?|ml|caixas?|cx|caixinhas?|fardos?|engradados?|pacotes?|pct|pcts|pacotinhos?|sacos?|sacolas?|sach[eê]s?|bandejas?|d[uú]zias?|latas?|garrafas?|gal[aã]o|gal[oõ]es|baldes?|potes?|rolos?|pe[cç]as?|cartelas?|centos?|barras?|vidros?';
const NOT_UNIT = `(?!\\s*(?:${UNIT_WORDS})(?!\\p{L}))`;
export const NUMBER = `(?<![\\d.,/\\p{L}])(?:${TYPED_MONEY})(?![\\d/]|[.,]\\d)`;
const EXPLICIT = new RegExp(
  `(?:(?:por\\s+)?r\\$\\s*(${TYPED_MONEY})(?![\\d]|[.,]\\d)|(?:por\\s+)?(${NUMBER})\\s*rea(?:is|l)(?!\\p{L})|(?<!\\p{L})por\\s+(${NUMBER})${NOT_UNIT})`,
  'giu',
);
const WITH_CENTS = new RegExp(
  `(?<![\\d.,/\\p{L}])((?:\\d{1,3}(?:\\.\\d{3})+|\\d{1,8}),\\d{2})(?!\\d)${NOT_UNIT}`,
  'giu',
);
const BARE = new RegExp(`(${NUMBER})${NOT_UNIT}(?!\\p{L})`, 'giu');

const NUMBER_WORDS: Readonly<Record<string, string>> = {
  um: '1',
  uma: '1',
  dois: '2',
  duas: '2',
  tres: '3',
  quatro: '4',
  cinco: '5',
  seis: '6',
  sete: '7',
  oito: '8',
  nove: '9',
  dez: '10',
};
const NUMBER_WORD = `(?:${Object.keys(NUMBER_WORDS).join('|')}|três)(?!\\p{L})`;
/** Começo de um item contado: "8 de 1L", "duas caixas". */
export const STARTS_IN_NUMBER = `(?:\\d|${NUMBER_WORD})`;
const LEADING_WORD = new RegExp(`^${NUMBER_WORD}`, 'iu');
const LEADING_QUANTITY = new RegExp(
  `^(\\d{1,7}(?:[.,]\\d{1,3})?)\\s*(?:(${UNIT_WORDS})(?!\\p{L}))?\\s*(?:de\\s+)?(?=\\p{L})`,
  'iu',
);

/** Sem espaços repetidos nem "de", "com" e pontuação soltos nas pontas. */
export const tidy = (text: string): string =>
  text
    .replace(/\s+/g, ' ')
    .replace(/^(?:[\s,;:.-]|(?:de|do|da|com|e|por)\s)+/iu, '')
    .replace(/(?:[\s,;:.-]|\s(?:de|do|da|com|e|por))+$/iu, '');

/** Tira o primeiro trecho que casa e devolve o resto. */
export function without(text: string, match: RegExpExecArray | null): string {
  if (!match) return text;
  const end = match.index + match[0].length;
  return `${text.slice(0, match.index)} ${text.slice(end)}`;
}

const lastOf = (text: string, pattern: RegExp): RegExpExecArray | null =>
  [...text.matchAll(pattern)].at(-1) ?? null;

/** O que tem R$, depois o que tem centavos, depois o último número solto. */
export function takeAmount(
  text: string,
  isPurchase: boolean,
): { rest: string; amount: string | null } {
  const bare = lastOf(text, BARE);
  // "comprei 3 pães": o único número é a quantidade. "gastei 35 pão": é o valor.
  const isQuantity =
    isPurchase && bare?.index === 0 && text.slice(bare[0].length).trim() !== '';
  const match =
    lastOf(text, EXPLICIT) ??
    lastOf(text, WITH_CENTS) ??
    (isQuantity ? null : bare);
  if (!match) return { rest: text, amount: null };
  const typed = match.slice(1).find((group) => group !== undefined) ?? '';
  return { rest: without(text, match), amount: typedMoney(typed) };
}

const plain = (text: string): string =>
  text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

/**
 * "seis" sozinho vira "6"; nulo se não for só um número por extenso.
 *
 * @example numberOfWord('Três') // '3'
 */
export const numberOfWord = (text: string): string | null =>
  NUMBER_WORDS[plain(text.trim())] ?? null;

/**
 * Separa a quantidade do começo: ela só vale se o item for um insumo.
 *
 * @example readItem('2 caixas de coca 2L') // { typed: '2 caixas de coca 2L', name: 'coca 2L', quantity: '2', unit: 'caixas' }
 */
export function readItem(text: string): TypedItem {
  const typed = tidy(text);
  const counted = typed.replace(
    LEADING_WORD,
    (word) => NUMBER_WORDS[plain(word)],
  );
  const match = LEADING_QUANTITY.exec(counted);
  if (!match) return { typed, name: typed, quantity: null, unit: null };
  return {
    typed,
    name: counted.slice(match[0].length),
    quantity: match[1].replace(',', '.'),
    unit: match[2]?.toLowerCase() ?? null,
  };
}
