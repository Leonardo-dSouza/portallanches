import { toCents } from '../common/money.js';
import { entryKey } from './added-entries.js';
import type { GivenDiscount, OrderEntry } from './order-pricing.js';

/** O desconto salvo de uma linha e a quantidade que ela tinha. */
export interface SavedLineDiscount {
  given: GivenDiscount;
  quantity: number;
}

/** Uma linha da edição; `keeps` = não disse nada sobre desconto. */
export interface EditedLine {
  entry: OrderEntry;
  keeps: boolean;
  /** A posição (de 1) dela no pedido salvo, quando a tela sabe. */
  savedLine?: number;
}

interface SavedLine {
  entry: OrderEntry;
  position: number;
}

type Match = (saved: SavedLine, line: EditedLine) => boolean;

const sameProduct: Match = (saved, { entry }) =>
  saved.entry.productId === entry.productId;
const samePosition: Match = (saved, line) =>
  saved.position === line.savedLine && sameProduct(saved, line);
const sameLine: Match = (saved, { entry }) =>
  entryKey(saved.entry) === entryKey(entry);

/**
 * O desconto salvo de cada linha da edição que não disse nada sobre desconto (null = nenhum).
 * Cada salvo vale para uma linha só: primeiro a que a tela apontou (duas linhas do mesmo produto
 * podem ter descontos diferentes), depois a idêntica e por fim a do mesmo produto, porque mudar a
 * observação não tira o brinde.
 *
 * @example savedDiscountsFor([{ entry: acaiSemGranola, keeps: true }], [acaiDeBrinde])[0]?.given.kind // 'GIFT'
 */
export function savedDiscountsFor(
  lines: EditedLine[],
  before: OrderEntry[],
): (SavedLineDiscount | null)[] {
  const pool = before
    .map((entry, index) => ({ entry, position: index + 1 }))
    .filter(({ entry }) => entry.lineDiscount);
  const search =
    (match: Match) => (found: SavedLineDiscount | null, index: number) =>
      found || !lines[index].keeps
        ? found
        : takeFrom(pool, (saved) => match(saved, lines[index]));
  return lines
    .map((): SavedLineDiscount | null => null)
    .map(search(samePosition))
    .map(search(sameLine))
    .map(search(sameProduct));
}

function takeFrom(
  pool: SavedLine[],
  matches: (saved: SavedLine) => boolean,
): SavedLineDiscount | null {
  const at = pool.findIndex(matches);
  if (at < 0) return null;
  const [{ entry }] = pool.splice(at, 1);
  if (!entry.lineDiscount) return null;
  return { given: entry.lineDiscount, quantity: entry.quantity };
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
