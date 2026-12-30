import { formatCents, toCents } from '../../common/money.js';
import { lineNetCents } from '../../orders/order-pricing.js';
import type {
  ComboLine,
  ItemRef,
  ProductSalesRow,
  SalesTotal,
} from '../contracts/answer-parts.js';
import type {
  BundleRecipe,
  ProductLine,
} from '../contracts/product-lines-source.js';

/** Linha de produto da Análise (`byCategory[].products`): balcão e entrega, sem iFood. */
export type StoreProductSales = {
  productId: number;
  quantity: number;
  revenue: string;
};

export type ProductSalesTables = {
  rows: ProductSalesRow[];
  total: SalesTotal;
  ifood: SalesTotal | null;
  inCombos: ComboLine[];
};

const ZERO: SalesTotal = { quantity: 0, revenue: '0.00' };

function sumOf(totals: readonly SalesTotal[]): SalesTotal {
  const quantity = totals.reduce((sum, item) => sum + item.quantity, 0);
  const cents = totals.reduce((sum, item) => sum + toCents(item.revenue), 0);
  return { quantity, revenue: formatCents(cents) };
}

function ifoodOf(
  ids: ReadonlySet<number>,
  lines: readonly ProductLine[],
): SalesTotal | null {
  const sold = lines.filter(
    (line) => line.channel === 'IFOOD' && ids.has(line.productId),
  );
  if (sold.length === 0) return null;
  return sumOf(
    sold.map((line) => ({
      quantity: line.quantity,
      revenue: formatCents(lineNetCents(line)),
    })),
  );
}

/** Unidades do produto dentro dos combos vendidos (os dois canais), com o nome de cada combo. */
function comboLineOf(
  productId: number,
  bundles: readonly BundleRecipe[],
  lines: readonly ProductLine[],
): ComboLine | null {
  let quantity = 0;
  const combos: string[] = [];
  for (const bundle of bundles) {
    const inside = bundle.items.find((item) => item.productId === productId);
    const sold = lines
      .filter((line) => line.productId === bundle.id)
      .reduce((sum, line) => sum + line.quantity, 0);
    if (!inside || sold === 0) continue;
    quantity += inside.quantity * sold;
    combos.push(bundle.name);
  }
  return quantity > 0 ? { productId, quantity, combos } : null;
}

/** Desativado sem venda nenhuma no período só faria barulho na tabela. */
const isShown = (row: ProductSalesRow, inCombos: readonly ComboLine[]) =>
  row.active ||
  row.quantity > 0 ||
  inCombos.some((combo) => combo.productId === row.id);

/**
 * Tabela de vendas dos produtos achados: quantidade e faturamento como na Análise (total só deles), iFood e
 * combos à parte (risco 1 e opção A do iFood). Ordem: do que mais saiu ao que menos.
 *
 * @example productSales({ matches: [lata], storeRows: [{ productId: 1, quantity: 20, revenue: '140.00' }], lines: [], bundles: [] }).total // { quantity: 20, revenue: '140.00' }
 */
export function productSales(args: {
  matches: readonly ItemRef[];
  storeRows: readonly StoreProductSales[];
  lines: readonly ProductLine[];
  bundles: readonly BundleRecipe[];
}): ProductSalesTables {
  const { matches, storeRows, lines, bundles } = args;
  const inCombos = matches
    .map((item) => comboLineOf(item.id, bundles, lines))
    .filter((combo): combo is ComboLine => combo !== null);
  const rows = matches
    .map((item) => {
      const sold = storeRows.find((row) => row.productId === item.id);
      return { ...item, ...ZERO, ...pickTotal(sold) };
    })
    .filter((row) => isShown(row, inCombos))
    .sort((a, b) => b.quantity - a.quantity);
  const ids = new Set(matches.map((item) => item.id));
  return { rows, total: sumOf(rows), ifood: ifoodOf(ids, lines), inCombos };
}

const pickTotal = (sold: StoreProductSales | undefined): Partial<SalesTotal> =>
  sold ? { quantity: sold.quantity, revenue: sold.revenue } : {};
