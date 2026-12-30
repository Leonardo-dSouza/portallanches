import { toCents } from '../common/money.js';
import { entryKey } from './added-entries.js';
import type { GivenDiscount, OrderEntry } from './order-pricing.js';

/** O desconto salvo de uma linha e a quantidade que ela tinha. */
export interface SavedLineDiscount {
  given: GivenDiscount;
  quantity: number;
}

type Match = (saved: OrderEntry, entry: OrderEntry) => boolean;

const sameLine: Match = (saved, entry) => entryKey(saved) === entryKey(entry);
const sameProduct: Match = (saved, entry) =>
  saved.productId === entry.productId;

/**
 * O desconto salvo de cada linha da edição que não disse nada sobre desconto (null = nenhum).
 * Cada salvo vale para uma linha só: primeiro a linha idêntica, depois a do mesmo produto, porque
 * mudar a observação não tira o brinde.
 *
 * @example savedDiscountsFor([acaiSemGranola], [true], [acaiDeBrinde])[0]?.given.kind // 'GIFT'
 */
export function savedDiscountsFor(
  entries: OrderEntry[],
  keeps: boolean[],
  before: OrderEntry[],
): (SavedLineDiscount | null)[] {
  const pool = before.filter((saved) => saved.lineDiscount);
  const search =
    (match: Match) => (found: SavedLineDiscount | null, index: number) =>
      found || !keeps[index]
        ? found
        : takeFrom(pool, (saved) => match(saved, entries[index]));
  return entries
    .map((): SavedLineDiscount | null => null)
    .map(search(sameLine))
    .map(search(sameProduct));
}

function takeFrom(
  pool: OrderEntry[],
  matches: (saved: OrderEntry) => boolean,
): SavedLineDiscount | null {
  const at = pool.findIndex(matches);
  if (at < 0) return null;
  const [saved] = pool.splice(at, 1);
  if (!saved.lineDiscount) return null;
  return { given: saved.lineDiscount, quantity: saved.quantity };
}

/**
 * O desconto salvo, congelado em reais: diminui na proporção de quanto a base encolheu e nunca
 * aumenta sozinho (o que entrou depois é pelo preço cheio).
 *
 * @example keptCents({ kind: 'COST', amount: '39.06' }, 3, 6) // 1953
 */
export function keptCents(
  given: GivenDiscount,
  base: number,
  savedBase: number,
): number {
  const saved = toCents(given.amount);
  if (savedBase <= 0 || base >= savedBase) return saved;
  return Math.round((saved * base) / savedBase);
}
