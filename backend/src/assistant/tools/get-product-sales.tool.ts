import type {
  AnswerOption,
  CardBody,
  CardDraft,
  ItemRef,
  PeriodLabel,
} from '../contracts/answer-parts.js';
import type {
  AssistantTool,
  BusinessToday,
  ToolCall,
} from '../contracts/assistant-tool.js';
import type { ProductLinesSource } from '../contracts/product-lines-source.js';
import { ToolInputError } from '../contracts/tool-input-error.js';
import { searchItems, type SearchableItem } from '../domain/item-search.js';
import { resolveAnswerPeriod, type PeriodInput } from '../domain/periods.js';
import {
  productSales,
  type ProductSalesTables,
} from '../domain/product-sales.js';
import {
  includeOption,
  periodOptions,
  rememberAliasOption,
  suggestionOptions,
} from '../domain/refine-options.js';
import type {
  AnalyticsReader,
  CatalogReader,
  FirstSaleReader,
} from './tool-reads.js';

/** Uma das duas: a busca do dono ou os ids que a própria ferramenta devolveu; as duas = veio de um clique. */
export type ProductSalesInput = {
  busca?: string;
  produtoIds?: number[];
  periodo?: PeriodInput;
};

type ItemPick = {
  matches: ItemRef[];
  similarCount: number;
  leftOut: ItemRef[];
  suggestions: ItemRef[];
};

export type ProductSalesOutput =
  | ({ found: true; period: PeriodLabel } & Omit<ItemPick, 'matches'> &
      ProductSalesTables)
  | {
      found: false;
      busca: string;
      period: PeriodLabel;
      suggestions: ItemRef[];
    };

export type ProductRecords = ProductLinesSource &
  CatalogReader &
  FirstSaleReader;

const ONLY_IDS = { similarCount: 0, leftOut: [], suggestions: [] };

function requireProducts(
  catalog: readonly SearchableItem[],
  ids: readonly number[],
): ItemRef[] {
  const missing = ids.filter((id) => !catalog.some((item) => item.id === id));
  if (missing.length > 0) {
    throw new ToolInputError(
      `Produto ${missing.join(', ')} não existe: esperado um id devolvido por get_product_sales`,
    );
  }
  return catalog.filter((item) => ids.includes(item.id));
}

/** Ids vencem a busca (vieram de um clique); sem ids, a análise de nomes escolhe. */
function pickProducts(
  input: ProductSalesInput,
  catalog: readonly SearchableItem[],
): ItemPick {
  if (input.produtoIds) {
    return { ...ONLY_IDS, matches: requireProducts(catalog, input.produtoIds) };
  }
  const { matches, similarCount, leftOut, suggestions } = searchItems(
    input.busca ?? '',
    catalog,
  );
  return { matches, similarCount, leftOut, suggestions };
}

const isSinceStart = (periodo: PeriodInput | undefined): boolean =>
  periodo !== undefined &&
  'preset' in periodo &&
  periodo.preset === 'desde_o_inicio';

/**
 * Quantidade e faturamento de cada produto que casa com a busca (todos, não só os 10 do ranking), como na
 * Análise; iFood e combos à parte. Uma chamada responde "quantas cocas vendi?".
 *
 * @example await tool.handle(call) // { found: true, rows: [{ name: 'Coca-Cola Lata', quantity: 20, ... }], leftOut: [Doce Cocada] }
 */
export class GetProductSalesTool implements AssistantTool<
  ProductSalesInput,
  ProductSalesOutput
> {
  readonly name = 'get_product_sales';

  constructor(
    private readonly analytics: AnalyticsReader<'byCategory'>,
    private readonly records: ProductRecords,
    private readonly today: BusinessToday,
  ) {}

  async handle(call: ToolCall<ProductSalesInput>): Promise<ProductSalesOutput> {
    const input = call.input();
    const [period, catalog] = await Promise.all([
      this.periodOf(input.periodo),
      this.records.products(),
    ]);
    const { matches, ...picked } = pickProducts(input, catalog);
    if (matches.length === 0) {
      const { suggestions } = picked;
      return { found: false, busca: input.busca ?? '', period, suggestions };
    }
    const tables = await this.tablesFor(matches, period);
    return { found: true, period, ...picked, ...tables };
  }

  /** A primeira venda só é lida quando o período é "desde o início". */
  private async periodOf(periodo: PeriodInput | undefined) {
    const firstSale = isSinceStart(periodo)
      ? await this.records.firstSaleDate()
      : null;
    return resolveAnswerPeriod(periodo, this.today(), firstSale);
  }

  private async tablesFor(matches: ItemRef[], period: PeriodLabel) {
    const ids = new Set(matches.map((item) => item.id));
    const bundles = (await this.records.bundles()).filter((bundle) =>
      bundle.items.some((item) => ids.has(item.productId)),
    );
    const lineIds = [...ids, ...bundles.map((bundle) => bundle.id)];
    const [report, lines] = await Promise.all([
      this.analytics.forRange(period.from, period.to),
      this.records.lines(period.from, period.to, lineIds),
    ]);
    const storeRows = report.byCategory.flatMap((group) => group.products);
    return productSales({ matches, storeRows, lines, bundles });
  }
}

/** "Não achei; quis dizer…?": cartão sem tabela, só com as sugestões. */
const NOTHING_SOLD: Omit<
  Extract<CardBody, { kind: 'product_sales' }>,
  'query' | 'period' | 'suggestions'
> = {
  kind: 'product_sales',
  rows: [],
  total: { quantity: 0, revenue: '0.00' },
  ifood: null,
  inCombos: [],
  similarCount: 0,
  leftOut: [],
};

const refOf = ({ id, name, category, active }: ItemRef): ItemRef => ({
  id,
  name,
  category,
  active,
});

function foundOptions(
  output: Extract<ProductSalesOutput, { found: true }>,
  input: ProductSalesInput,
  today: string,
): AnswerOption[] {
  const shown = output.rows.map(refOf);
  const ids = shown.map((item) => item.id);
  const include = includeOption(output.leftOut, ids);
  // Veio de clique (busca + ids): o segundo clique ensina o apelido.
  const remember =
    input.busca !== undefined && input.produtoIds !== undefined
      ? rememberAliasOption(input.busca, shown, 'PRODUCT')
      : null;
  return [...periodOptions(today), include, remember].filter(
    (option): option is AnswerOption => option !== null,
  );
}

/**
 * Cartão `product_sales`: tabela com os períodos, "Incluir …" e "Lembrar que …"; sem achado, só as sugestões
 * ("Não achei; quis dizer…?"); sem achado nem sugestão, nenhum cartão.
 *
 * @example productSalesCard(output, { busca: 'coca' }, '2026-12-20')?.options.at(-1)?.label // 'Incluir Doce Cocada'
 */
export function productSalesCard(
  output: ProductSalesOutput,
  input: ProductSalesInput,
  today: string,
): CardDraft | null {
  const query = input.busca ?? null;
  if (output.found) {
    const { found: _found, ...tables } = output;
    const body: CardBody = { kind: 'product_sales', query, ...tables };
    return { body, options: foundOptions(output, input, today) };
  }
  if (output.suggestions.length === 0) return null;
  const { period, suggestions } = output;
  const body: CardBody = { ...NOTHING_SOLD, query, period, suggestions };
  return { body, options: suggestionOptions(suggestions) };
}
