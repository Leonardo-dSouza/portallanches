import { TYPED_MONEY, typedMoney } from '../../common/typed-money.js';
import { PAYMENT_WORDS, takeDiscount } from './expense-command.js';
import type { MissingField } from './missing.js';
import { takeDay, type SpokenDay } from './spoken-day.js';
import { moneyList, readMoney } from './typed-answer.js';
import { numberOfWord, tidy, UNIT_WORDS } from './typed-item.js';

// Lê "69 reais, de 2L e no Mercado Exemplo" sem IA: tira do texto o que reconhece, em qualquer ordem, e devolve o
// que sobrou. O que tem duas leituras não é adivinhado: vira aviso, e o bot pergunta de novo.

/** O que a resposta disse. O serviço liga as palavras ao cadastro. */
export interface FreeAnswer {
  day: SpokenDay | null;
  discount: string | null;
  place: string | null;
  /** "paguei": o valor já é o que saiu do bolso. */
  isPaid: boolean;
  amounts: string[];
  /** "6", "2 fardos". */
  quantity: string | null;
  /** "2L", "600 ml": completa o item ou diz a quantidade de quem é vendido por peso. */
  sizes: string[];
  /** Um número da lista de tipos. */
  typeNumber: string | null;
  words: string[];
  problems: string[];
}

const NOISE = new RegExp(
  `(?<!\\p{L})(?:(?:no|ao) (?:total|todo)|no geral|na verdade|(?:n[ao]|em|com|de)\\s+${PAYMENT_WORDS})(?!\\p{L})`,
  'giu',
);
const SIZE_UNIT = '(?:ml|litros?|lts?|l|kg|kgs|quilos?|g|gramas?)';
const SIZE = `\\d{1,4}(?:[.,]\\d{1,3})?\\s*${SIZE_UNIT}(?!\\p{L})`;
const NOT_UNIT = `(?!\\s*(?:${UNIT_WORDS})(?!\\p{L}))`;
const MONEY = `(?<![\\d.,])(${TYPED_MONEY})(?![\\d]|[.,]\\d)`;
const SAID_MONEY = new RegExp(
  `(?:(?<!\\p{L})(?:por|custou|custaram|deu|paguei|gastei|valor(?:\\s+(?:de|foi))?|total(?:\\s+(?:de|foi))?)\\s+(?:r\\$\\s*)?|r\\$\\s*)${MONEY}${NOT_UNIT}(?:\\s*rea(?:is|l)(?!\\p{L}))?|${MONEY}\\s*(?:rea(?:is|l)|conto)(?!\\p{L})`,
  'giu',
);
const COUNTED = '\\d{1,7}(?:[.,]\\d{1,3})?';
const SAID_QUANTITY = new RegExp(
  `(?<!\\p{L})(?:foram|vieram|eram)\\s+(${COUNTED}(?:\\s*(?:${UNIT_WORDS})(?!\\p{L}))?)`,
  'iu',
);
/** "6 de 2L": o número antes do tamanho é a quantidade. */
const BEFORE_SIZE = new RegExp(
  `(?<![\\d.,])(${COUNTED})(?=\\s+de\\s+${SIZE})`,
  'iu',
);
const WITH_UNIT = new RegExp(
  `(?<![\\d.,])(${COUNTED}\\s*(?!${SIZE_UNIT}(?!\\p{L}))(?:${UNIT_WORDS}))(?!\\p{L})`,
  'iu',
);
const SIZES = new RegExp(`(?<![\\d.,])${SIZE}`, 'giu');
const PLACE =
  /(?<!\p{L})(?:n[ao]s?|em|pel[ao])\s+(?!de\s*\d|tamanho)(?=\p{L})/iu;
/** O nome do lugar vai até a pontuação ou até o que já é número ou valor. */
const PLACE_END =
  /\s*[,;\n]|\s+(?:e\s+)?(?:(?:foi|foram|vieram|custou|deu|por|paguei|de|r\$)\s*)*\d|\s+(?:e\s+)?r\$|\s+e\s+(?:foi|paguei|custou|deu|comprei)(?!\p{L})/iu;
const PLACE_MAX = 60;
const PAID = /(?<!\p{L})paguei(?!\p{L})/iu;
const EACH = /(?<!\p{L})cada(?!\p{L})/iu;
const FILLER =
  'foi|foram|era|eram|[eé]|custou|deu|ficou|paguei|gastei|comprei|vieram|os?|as?|de|do|da|tudo|total|valor|com|por|tamanho|lugar|que|acho|ou|cada|um|uma';
const FILLERS = new RegExp(
  `^(?:[\\s,;:.!-]|(?:${FILLER})(?!\\p{L}))+|(?:[\\s,;:.!-]|(?<!\\p{L})(?:${FILLER}))+$`,
  'giu',
);

type Taken = { rest: string; found: string[] };

/** Tira do texto tudo o que casa; no lugar fica um separador, para as pontas não se juntarem. */
function takeAll(text: string, pattern: RegExp): Taken {
  const found: string[] = [];
  const rest = text.replace(pattern, (...match: unknown[]) => {
    const groups = match.slice(1, -2);
    const said = groups.find((group) => typeof group === 'string');
    found.push(String(said ?? match[0]).trim());
    return ' ; ';
  });
  return { rest, found };
}

function takePlace(text: string): { rest: string; place: string | null } {
  const start = PLACE.exec(text);
  if (!start) return { rest: text, place: null };
  const after = text.slice(start.index + start[0].length);
  const end = PLACE_END.exec(after)?.index ?? after.length;
  const place = tidy(after.slice(0, end)).slice(0, PLACE_MAX).trim();
  const rest = `${text.slice(0, start.index)} ; ${after.slice(end)}`;
  return { rest, place: place || null };
}

const segmentsOf = (text: string): string[] =>
  text
    .split(/[;\n]|,(?!\d)|(?<!\d),|\s+e\s+(?=\d)|(?<=\d)\s+e\s+/u)
    .map((part) => part.replace(FILLERS, '').trim())
    .filter(Boolean);

function numbersIn(segment: string): string[] {
  return readMoney(segment) ? [segment] : moneyList(segment);
}

/** Um número solto só tem leitura certa quando só uma coisa que falta é número. */
function placeNumbers(
  answer: FreeAnswer,
  numbers: string[],
  fields: readonly MissingField[],
): FreeAnswer {
  if (numbers.length === 0) return answer;
  const wantsMoney =
    fields.some((field) => field === 'amount' || field === 'amounts') &&
    answer.amounts.length === 0;
  const wantsQuantity = fields.includes('quantity') && !answer.quantity;
  const isMoney = numbers.some((number) => /,\d{2}$/.test(number));
  if (wantsMoney && wantsQuantity && !isMoney)
    return withProblem(answer, unsure(numbers));
  if (wantsMoney) return { ...answer, amounts: numbers.map(typedMoney) };
  return placeSingle(answer, numbers, fields, wantsQuantity);
}

const unsure = (numbers: string[]): string =>
  numbers.length === 1
    ? `Não sei se ${numbers[0]} é o valor ou a quantidade. Escreva como 35 reais ou 6 un.`
    : 'Não sei qual número é o valor e qual é a quantidade. Escreva como 35 reais e 6 un.';

function placeSingle(
  answer: FreeAnswer,
  numbers: string[],
  fields: readonly MissingField[],
  wantsQuantity: boolean,
): FreeAnswer {
  const [number] = numbers;
  const isSingle = numbers.length === 1;
  if (isSingle && wantsQuantity) return { ...answer, quantity: number };
  if (isSingle && fields.includes('type'))
    return { ...answer, typeNumber: number };
  if (isSingle && fields.includes('item'))
    return { ...answer, sizes: [...answer.sizes, number] };
  return withProblem(answer, notUnderstood(numbers.join(' e ')));
}

const withProblem = (answer: FreeAnswer, problem: string): FreeAnswer => ({
  ...answer,
  problems: [...answer.problems, problem],
});

/**
 * @example notUnderstood('vinte') // 'Não entendi "vinte".'
 */
export const notUnderstood = (text: string): string =>
  `Não entendi "${text.slice(0, 40)}".`;

/** "foram 12" vale sempre, até para corrigir; as outras formas, só se a quantidade está faltando. */
function takeQuantity(text: string, isWanted: boolean): Taken {
  const patterns = isWanted
    ? [SAID_QUANTITY, BEFORE_SIZE, WITH_UNIT]
    : [SAID_QUANTITY];
  for (const pattern of patterns) {
    const taken = takeAll(text, pattern);
    if (taken.found.length > 0) return taken;
  }
  return { rest: text, found: [] };
}

/** "10 reais cada" não é o total, e multiplicar seria adivinhar o que a pessoa pagou. */
function withoutEach(answer: FreeAnswer, text: string): FreeAnswer {
  if (!EACH.test(text) || answer.amounts.length === 0) return answer;
  return withProblem(
    { ...answer, amounts: [] },
    'Preciso do total que foi pago, e não do preço de cada um.',
  );
}

function leftoversOf(text: string): { numbers: string[]; words: string[] } {
  const segments = segmentsOf(text).map((s) => numberOfWord(s) ?? s);
  return {
    numbers: segments.flatMap(numbersIn),
    words: segments.filter((segment) => numbersIn(segment).length === 0),
  };
}

/**
 * O que a resposta diz, na ordem em que vier. `fields` é o que estava faltando: decide o que um número solto é.
 *
 * @example readFreeAnswer('69 reais, de 2L e no Mercado Exemplo', ['amount', 'item', 'place']) // { amounts: ['69.00'], sizes: ['2L'], place: 'Mercado Exemplo', … }
 */
export function readFreeAnswer(
  text: string,
  fields: readonly MissingField[],
): FreeAnswer {
  const { rest: undated, day } = takeDay(text);
  const { rest: full, discount } = takeDiscount(undated);
  const placed = takePlace(full.replace(NOISE, ' ; '));
  const money = takeAll(placed.rest, SAID_MONEY);
  const counted = takeQuantity(money.rest, fields.includes('quantity'));
  const sized = takeAll(counted.rest, SIZES);
  const { numbers, words } = leftoversOf(sized.rest);
  const answer: FreeAnswer = {
    day,
    discount,
    place: placed.place,
    isPaid: PAID.test(text),
    amounts: money.found.map(typedMoney),
    quantity: counted.found[0] ?? null,
    sizes: sized.found,
    typeNumber: null,
    words,
    problems: [],
  };
  return withoutEach(placeNumbers(answer, numbers, fields), text);
}
