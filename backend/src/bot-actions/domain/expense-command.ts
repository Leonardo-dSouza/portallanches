import { BadRequestException } from '@nestjs/common';
import { TYPED_MONEY, typedMoney } from '../../common/typed-money.js';

// Lê "comprei 2 caixas refrigerante 2 l 90 no Mercado Exemplo desconto 10" sem IA. O que sobra de dúvida o bot
// pergunta; o que foi entendido errado aparece no resumo, antes de gravar.

/** Um item como foi escrito; a quantidade só vale se ele for um insumo. */
export interface TypedItem {
  typed: string;
  name: string;
  quantity: string | null;
  unit: string | null;
}

export interface ExpenseCommand {
  item: TypedItem;
  amount: string | null;
  /** "paguei" diz o que saiu do bolso; as outras palavras, o valor cheio. */
  amountIs: 'full' | 'paid';
  discount: string | null;
  place: string | null;
  date: { day: number; month: number } | null;
}

const COMMAND = /^(gasto|gastei|paguei|comprei)(?![\p{L}\d])[\s:,]*/iu;
const QUESTION =
  /\?|(?<!\p{L})(?:quanto|quantos|quanta|quantas|qual|quais)(?!\p{L})/iu;
/** "gasto do mês", "gasto total de hoje": é pergunta, e não lançamento. */
const ABOUT_PERIOD =
  /^(?:(?:d[aeo]s?|n[ao]s?|total|m[eé]dio)\s+)*(?:hoje|ontem|noite|dia|semana|m[eê]s|ano|total|m[eé]dio)(?!\p{L})/iu;

const DATE = /(?<!\p{L})dia\s+(\d{1,2})\/(\d{1,2})(?!\d)/iu;
const DISCOUNT_AFTER = new RegExp(
  `(?<!\\p{L})(?:com\\s+|e\\s+)?desconto\\s+(?:de\\s+)?(?:r\\$\\s*)?(${TYPED_MONEY})(?![\\d,.]*\\d)(\\s*%)?(?:\\s*rea(?:is|l)(?!\\p{L}))?`,
  'iu',
);
const DISCOUNT_BEFORE = new RegExp(
  `(?<!\\p{L})(?:com\\s+|e\\s+)?(?:r\\$\\s*)?(?<![\\d.,])(${TYPED_MONEY})(\\s*%)?(?:\\s*rea(?:is|l))?\\s+de\\s+desconto(?!\\p{L})`,
  'iu',
);
const PLACE = /(?<!\p{L})(?:n[ao]s?|em)\s+(?=\S)/giu;
/** "20 no pix" diz como pagou, e não onde. */
const PAYMENT =
  /^(?:o\s+)?(?:dinheiro|pix|cart[aã]o|d[eé]bito|cr[eé]dito)(?:\s+de\s+(?:d[eé]bito|cr[eé]dito))?(?!\p{L})/iu;

/** Medida ou embalagem depois do número: "2 caixas", "2L". Número assim nunca é valor. */
export const UNIT_WORDS =
  'un|unid|unids|unidades?|und|unds|kg|kgs|quilos?|kilos?|g|gr|gramas?|l|lt|lts|litros?|ml|caixas?|cx|caixinhas?|fardos?|engradados?|pacotes?|pct|pcts|pacotinhos?|sacos?|sacolas?|sach[eê]s?|bandejas?|d[uú]zias?|latas?|garrafas?|gal[aã]o|gal[oõ]es|baldes?|potes?|rolos?|pe[cç]as?|cartelas?|centos?|barras?|vidros?';
const NOT_UNIT = `(?!\\s*(?:${UNIT_WORDS})(?!\\p{L}))`;
const NUMBER = `(?<![\\d.,/\\p{L}])(?:${TYPED_MONEY})(?![\\d/]|[.,]\\d)`;
const EXPLICIT = new RegExp(
  `(?:(?:por\\s+)?r\\$\\s*(${TYPED_MONEY})(?![\\d]|[.,]\\d)|(?:por\\s+)?(${NUMBER})\\s*rea(?:is|l)(?!\\p{L})|(?<!\\p{L})por\\s+(${NUMBER})${NOT_UNIT})`,
  'giu',
);
const WITH_CENTS = new RegExp(
  `(?<![\\d.,/\\p{L}])((?:\\d{1,3}(?:\\.\\d{3})+|\\d{1,8}),\\d{2})(?!\\d)${NOT_UNIT}`,
  'giu',
);
const BARE = new RegExp(`(${NUMBER})${NOT_UNIT}(?!\\p{L})`, 'giu');
const ENDS_IN_NUMBER = new RegExp(
  `(?:r\\$\\s*)?${NUMBER}(?:\\s*reais)?\\s*$`,
  'iu',
);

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
const LEADING_WORD = new RegExp(
  `^(${Object.keys(NUMBER_WORDS).join('|')}|três)(?!\\p{L})`,
  'iu',
);
const LEADING_QUANTITY = new RegExp(
  `^(\\d{1,7}(?:[.,]\\d{1,3})?)\\s*(?:(${UNIT_WORDS})(?!\\p{L}))?\\s*(?:de\\s+)?(?=\\p{L})`,
  'iu',
);

const PLACE_MAX = 60;

const tidy = (text: string): string =>
  text
    .replace(/\s+/g, ' ')
    .replace(/^(?:[\s,;:.-]|(?:de|do|da|com|e|por)\s)+/iu, '')
    .replace(/(?:[\s,;:.-]|\s(?:de|do|da|com|e|por))+$/iu, '');

/** Tira o primeiro trecho que casa e devolve o resto. */
function without(text: string, match: RegExpExecArray | null): string {
  if (!match) return text;
  const end = match.index + match[0].length;
  return `${text.slice(0, match.index)} ${text.slice(end)}`;
}

const lastOf = (text: string, pattern: RegExp): RegExpExecArray | null =>
  [...text.matchAll(pattern)].at(-1) ?? null;

function takeDiscount(text: string): { rest: string; discount: string | null } {
  const match = DISCOUNT_BEFORE.exec(text) ?? DISCOUNT_AFTER.exec(text);
  if (match?.[2])
    throw new BadRequestException(
      `Mande o desconto em reais, como desconto 5. Recebi ${match[1]}%.`,
    );
  const discount = match ? typedMoney(match[1]) : null;
  return {
    rest: without(text, match),
    discount: discount === '0.00' ? null : discount,
  };
}

/**
 * O lugar vem depois de "na/no/em", após um número. "pão na chapa 10" não tem lugar: o número está depois. Com
 * "comprei", que nunca fala da chapa, vale também "comprei pão no Mercado Exemplo 35".
 */
function takePlace(
  text: string,
  isPurchase: boolean,
): { rest: string; place: string | null } {
  const start = [...text.matchAll(PLACE)].find(
    ({ index }) => isPurchase || /\d/.test(text.slice(0, index)),
  );
  if (!start) return { rest: text, place: null };
  const head = text.slice(0, start.index);
  const clause = text.slice(start.index + start[0].length);
  const number = ENDS_IN_NUMBER.exec(clause);
  if (number && !isPurchase) return { rest: text, place: null };
  const named = number ? clause.slice(0, number.index) : clause;
  const place = tidy(named.replace(PAYMENT, ' ')).slice(0, PLACE_MAX).trim();
  return { rest: `${head} ${number?.[0] ?? ''}`, place: place || null };
}

/** O que tem R$, depois o que tem centavos, depois o último número solto. */
function takeAmount(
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

function readDate(match: RegExpExecArray | null): ExpenseCommand['date'] {
  return match && { day: Number(match[1]), month: Number(match[2]) };
}

/**
 * O lançamento escrito; nulo se a mensagem não é um (começa com outra palavra ou é pergunta).
 *
 * @example parseExpense('gasto gelo 20 no Mercado Exemplo')?.place // 'Mercado Exemplo'
 */
export function parseExpense(text: string): ExpenseCommand | null {
  const command = COMMAND.exec(text.trim());
  if (!command || QUESTION.test(text)) return null;
  const body = text.trim().slice(command[0].length);
  if (ABOUT_PERIOD.test(body)) return null;
  const word = command[1].toLowerCase();
  const isPurchase = word === 'comprei';
  const date = DATE.exec(body);
  const { rest, discount } = takeDiscount(without(body, date));
  const placed = takePlace(rest.trim(), isPurchase);
  const valued = takeAmount(placed.rest.trim(), isPurchase);
  return {
    item: readItem(valued.rest),
    amount: valued.amount,
    amountIs: word === 'paguei' ? 'paid' : 'full',
    discount,
    place: placed.place,
    date: readDate(date),
  };
}
