import { BadRequestException } from '@nestjs/common';
import { QUESTION } from '../../common/question-words.js';
import { TYPED_MONEY, typedMoney } from '../../common/typed-money.js';
import { readItems, type PricedItem } from './item-list.js';
import { takeDay, type SpokenDay } from './spoken-day.js';
import { NUMBER, STARTS_IN_NUMBER, tidy, without } from './typed-item.js';

// Lê "comprei 2 caixas refrigerante 2 l 90 no Mercado Exemplo desconto 10" sem IA. O que sobra de dúvida o bot
// pergunta; o que foi entendido errado aparece no resumo, antes de gravar.

export interface ExpenseCommand {
  /** Um ou mais; cada um com o valor dele só quando a pessoa disse o de todos. */
  items: PricedItem[];
  amount: string | null;
  /** "paguei" diz o que saiu do bolso; as outras palavras, o valor cheio. */
  amountIs: 'full' | 'paid';
  discount: string | null;
  place: string | null;
  day: SpokenDay | null;
}

/** "Quero lançar" virou o nome de um item em 2026-12-30: é o começo de um gasto, como a palavra "gasto". */
const OPENING =
  '(?:(?:eu\\s+)?quero\\s+)?(?:lan[cç]ar|adicionar)(?:\\s+(?:um|uma|o|a))?(?:\\s+(?:gasto|compra)(?:\\s+de)?)?';
const COMMAND = new RegExp(
  `^(?:gasto|gastei|paguei|comprei|${OPENING})(?![\\p{L}\\d])[\\s:,]*`,
  'iu',
);
const ONLY_OPENING = new RegExp(`^${OPENING}[\\s.!]*$`, 'iu');
/** "gasto do mês", "gasto total de hoje": é pergunta, e não lançamento. */
const ABOUT_PERIOD =
  /^(?:(?:d[aeo]s?|n[ao]s?|total|m[eé]dio)\s+)*(?:hoje|ontem|noite|dia|semana|m[eê]s|ano|total|m[eé]dio)(?!\p{L})/iu;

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
export const PAYMENT_WORDS =
  '(?:o\\s+)?(?:dinheiro|pix|cart[aã]o|d[eé]bito|cr[eé]dito)(?:\\s+de\\s+(?:d[eé]bito|cr[eé]dito))?';
const PAYMENT = new RegExp(`^${PAYMENT_WORDS}(?!\\p{L})`, 'iu');

const ENDS_IN_NUMBER = new RegExp(
  `(?:r\\$\\s*)?${NUMBER}(?:\\s*reais)?\\s*$`,
  'iu',
);
/** Depois do lugar pode vir outro item: "no Mercado Exemplo, 8 de 1L". */
const NEXT_ITEM = new RegExp(
  `(?:\\s*[\\n;,]\\s*|\\s+e\\s+)(?=${STARTS_IN_NUMBER})`,
  'iu',
);

const PLACE_MAX = 60;

/** O desconto em reais, tirado do texto. Lança 400 se veio em porcentagem. */
export function takeDiscount(text: string): {
  rest: string;
  discount: string | null;
} {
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
  const { named, tail, hasNumber } = splitClause(
    text.slice(start.index + start[0].length),
  );
  if (hasNumber && !isPurchase) return { rest: text, place: null };
  const place = tidy(named.replace(PAYMENT, ' ')).slice(0, PLACE_MAX).trim();
  return { rest: `${head} ${tail}`, place: place || null };
}

/** O nome do lugar e o que vem depois dele: outro item ou o valor. */
function splitClause(after: string) {
  const next = NEXT_ITEM.exec(after);
  const number = next ? null : ENDS_IN_NUMBER.exec(after);
  const end = next?.index ?? number?.index ?? after.length;
  return {
    named: after.slice(0, end),
    tail: after.slice(end),
    hasNumber: number !== null,
  };
}

/**
 * Só a vontade de lançar, sem dizer o quê.
 *
 * @example isOnlyOpening('Quero lançar') // true
 */
export const isOnlyOpening = (text: string): boolean =>
  ONLY_OPENING.test(text.trim());

/** "gasto do mês" e "gasto de ontem" pedem um número; "gastei ontem 35 no mercado" lança um. */
const isAboutPeriod = (rest: string, hasDay: boolean): boolean =>
  ABOUT_PERIOD.test(rest.trim()) || (hasDay && tidy(rest) === '');

/**
 * O lançamento escrito; nulo se a mensagem não é um (começa com outra palavra ou é pergunta).
 *
 * @example parseExpense('gasto gelo 20 no Mercado Exemplo')?.place // 'Mercado Exemplo'
 */
export function parseExpense(text: string): ExpenseCommand | null {
  const command = COMMAND.exec(text.trim());
  if (!command || QUESTION.test(text)) return null;
  const [opened] = command;
  const body = isOnlyOpening(text) ? '' : text.trim().slice(opened.length);
  const { rest: said, day } = takeDay(body);
  if (isAboutPeriod(said, day !== null)) return null;
  const isPurchase = /compr/i.test(opened);
  const { rest, discount } = takeDiscount(said);
  const placed = takePlace(rest.trim(), isPurchase);
  const amountIs = /^paguei/i.test(opened) ? 'paid' : 'full';
  const { place } = placed;
  return {
    ...readItems(placed.rest.trim(), isPurchase),
    amountIs,
    discount,
    place,
    day,
  };
}
