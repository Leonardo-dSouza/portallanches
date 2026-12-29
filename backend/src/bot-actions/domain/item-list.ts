import { BadRequestException } from '@nestjs/common';
import { formatCents, toCents } from '../../common/money.js';
import { TYPED_MONEY, typedMoney } from '../../common/typed-money.js';
import {
  NUMBER,
  readItem,
  STARTS_IN_NUMBER,
  takeAmount,
  tidy,
  UNIT_WORDS,
  type TypedItem,
} from './typed-item.js';

export interface PricedItem extends TypedItem {
  amount: string | null;
}

interface ItemList {
  items: PricedItem[];
  /** O total: o que foi escrito, ou a soma quando cada item tem o seu. */
  amount: string | null;
}

/** Cabem na lista de "qual está errado?" do WhatsApp. */
export const MAX_ITEMS = 10;

/** Vírgula entre números ("12,5") não separa; "e" só separa antes de número. */
const SEPARATOR = new RegExp(
  `\\s*(?:\\n|;|(?<!\\d),|,(?!\\d))\\s*|\\s+e\\s+(?=${STARTS_IN_NUMBER})`,
  'iu',
);
const ONLY_MONEY = new RegExp(
  `^(?:total\\s+)?(?:r\\$\\s*)?(${TYPED_MONEY})(?:\\s*reais)?$`,
  'iu',
);
const ENDS_IN_MONEY = new RegExp(
  `^(.+?)\\s+(por\\s+)?(?:r\\$\\s*)?(${NUMBER})(?:\\s*reais)?$`,
  'iu',
);
const SIZE = '\\d{1,4}(?:[.,]\\d{1,3})?\\s*(?:ml|litros?|lts?|l|kg|g)';
/** "8 de 1L": só a quantidade e o tamanho; o nome é o do item anterior. */
const ONLY_SIZE = new RegExp(
  `^(\\d{1,4})\\s*(?:(${UNIT_WORDS})(?!\\p{L}))?\\s*(?:de\\s+)?(${SIZE})$`,
  'iu',
);
const SIZE_IN_NAME = new RegExp(`(?<![\\d.,])${SIZE}(?!\\p{L})`, 'iu');

interface Part {
  text: string;
  amount: string | null;
  /** "por 60" é sempre o valor daquele item, nunca o total. */
  isOwn: boolean;
}

function readPart(text: string): Part {
  const match = ENDS_IN_MONEY.exec(text);
  const named = match ? tidy(match[1]) : '';
  // "9 de 200": sem nome antes, o número não é valor.
  if (!match || !/\p{L}/u.test(named))
    return { text, amount: null, isOwn: false };
  return {
    text: named,
    amount: typedMoney(match[3]),
    isOwn: Boolean(match[2]),
  };
}

function sized(name: string, size: string): string {
  return SIZE_IN_NAME.test(name)
    ? name.replace(SIZE_IN_NAME, size)
    : `${name} ${size}`;
}

function readNamed(text: string, previous: TypedItem | undefined): TypedItem {
  const match = previous?.name ? ONLY_SIZE.exec(text) : null;
  if (!match || !previous) return readItem(text);
  const [, quantity, unit, size] = match;
  const name = sized(previous.name, size);
  const typed = [quantity, unit, name].filter(Boolean).join(' ');
  return { typed, name, quantity, unit: unit?.toLowerCase() ?? null };
}

/** O valor de cada um só vale se todos têm; sozinho no fim, é o total. */
function amountsOf(parts: Part[], total: string | null) {
  const none = parts.map(() => null);
  if (total !== null) return { each: none, amount: total };
  const each = parts.map(({ amount }) => amount);
  const known = each.filter((amount) => amount !== null);
  if (known.length === parts.length) return { each, amount: sumOf(known) };
  const last = parts.at(-1);
  const isTotal = known.length === 1 && last?.amount && !last.isOwn;
  return { each: none, amount: isTotal ? last.amount : null };
}

/**
 * @example sumOf(['60.00', '56.00']) // '116.00'
 */
export const sumOf = (amounts: readonly string[]): string =>
  formatCents(amounts.reduce((sum, amount) => sum + toCents(amount), 0));

/**
 * Os itens de uma mensagem, separados por vírgula, linha ou "e" antes de número. Lança 400 acima de 10.
 *
 * @example readItems('6 coca 2L, 8 de 1L e 9 de 200ml', true).items.map((i) => i.name) // ['coca 2L', 'coca 1L', 'coca 200ml']
 */
export function readItems(text: string, isPurchase: boolean): ItemList {
  const segments = text.split(SEPARATOR).map(tidy).filter(Boolean);
  const totals = segments.flatMap((part) => ONLY_MONEY.exec(part)?.[1] ?? []);
  const named = segments.filter((part) => !ONLY_MONEY.test(part));
  const total = totals.length === 1 ? typedMoney(totals[0]) : null;
  if (named.length < 2) return readSingle(text, named, total, isPurchase);
  if (named.length > MAX_ITEMS)
    throw new BadRequestException(
      `Recebi ${named.length} itens, e cabem até ${MAX_ITEMS} por mensagem. Mande em duas partes.`,
    );
  const parts = named.map(readPart);
  const { each, amount } = amountsOf(parts, total);
  const items: PricedItem[] = [];
  for (const [index, part] of parts.entries())
    items.push({ ...readNamed(part.text, items.at(-1)), amount: each[index] });
  return { items, amount };
}

function readSingle(
  text: string,
  named: string[],
  total: string | null,
  isPurchase: boolean,
): ItemList {
  const valued =
    named.length === 1 && total !== null
      ? { rest: named[0], amount: total }
      : takeAmount(text, isPurchase);
  return {
    items: [{ ...readItem(valued.rest), amount: null }],
    amount: valued.amount,
  };
}
