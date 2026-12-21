// Pergunta salva (Etapa 1.5, seção 13): a entrada do passo de origem com o período trocado pelo relativo
// equivalente ("esta semana" é sempre a semana corrente, ao contrário dos botões de refino, que guardam datas).
import type { AnswerCard, AnswerOption } from '../contracts/answer-parts.js';
import {
  PERIOD_PRESETS,
  PRESET_LABELS,
  shiftMonth,
  type PeriodPreset,
} from './periods.js';
import { isToolInput } from './refined-input.js';

type ToolInput = Record<string, unknown>;
type PeriodOption = Extract<AnswerOption, { kind: 'period' }>;

/** Sem relativo equivalente, a pergunta salva usa o padrão das respostas. */
const DEFAULT_PRESET: PeriodPreset = 'ultimas_4_semanas';
const LABEL_MAX_LENGTH = 40;
// Ids dos botões da série por mês (refine-options): "ultimos_3_meses", "ultimos_6_meses".
const MONTH_COUNT_ID = /^ultimos_(\d+)_meses$/;

const isPreset = (value: unknown): value is { preset: PeriodPreset } =>
  isToolInput(value) && typeof value.preset === 'string';

const isPeriodOption = (option: AnswerOption): option is PeriodOption =>
  option.kind === 'period';

/** O botão que tem as datas do cartão diz o que o dono quis ("Esta semana", o mês corrente, o anterior). */
function presetOf(option: PeriodOption | undefined): PeriodPreset {
  if (!option) return DEFAULT_PRESET;
  const preset = PERIOD_PRESETS.find((name) => name === option.id);
  if (preset) return preset;
  const month = option.createdOn.slice(0, 7);
  if (option.id === `mes-${month}`) return 'este_mes';
  if (option.id === `mes-${shiftMonth(month, -1)}`) return 'mes_passado';
  return DEFAULT_PRESET;
}

function relativePeriodo(stored: ToolInput, card: AnswerCard): ToolInput {
  const { periodo, ...rest } = stored;
  if (periodo === undefined || isPreset(periodo)) return stored;
  const range = 'period' in card ? card.period : null;
  const active = card.options
    .filter(isPeriodOption)
    .find(
      (option) =>
        option.period.de === range?.from && option.period.ate === range.to,
    );
  return { ...rest, periodo: { preset: presetOf(active) } };
}

/** Série por mês: "últimos N meses" e "desde o início" acompanham o mês corrente; o resto vira os 6 padrão. */
function relativeMonths(stored: ToolInput, card: AnswerCard): ToolInput {
  if (stored.desdeOInicio === true) return { desdeOInicio: true };
  if (card.kind !== 'monthly_sales') return {};
  const first = card.rows.at(0)?.month;
  const last = card.rows.at(-1)?.month;
  const active = card.options
    .filter(isPeriodOption)
    .find(
      (option) =>
        option.period.de.startsWith(`${first}-`) &&
        option.period.ate.startsWith(`${last}-`),
    );
  if (active?.id === 'desde_o_inicio') return { desdeOInicio: true };
  const count = active && MONTH_COUNT_ID.exec(active.id);
  return count ? { ultimosMeses: Number(count[1]) } : {};
}

/**
 * Entrada a guardar na pergunta salva: o período absoluto do cartão vira o preset relativo equivalente (padrão
 * últimas 4 semanas); preset e entrada sem período ficam como estão.
 *
 * @example relativeShortcutInput('get_product_sales', { busca: 'coca', periodo: { de: '2026-12-14', ate: '2026-12-16' } }, card) // { busca: 'coca', periodo: { preset: 'esta_semana' } }
 */
export function relativeShortcutInput(
  tool: string,
  stored: ToolInput,
  card: AnswerCard,
): ToolInput {
  if (tool === 'get_sales_by_month') return relativeMonths(stored, card);
  return relativePeriodo(stored, card);
}

/**
 * Entrada da ferramenta na hora de rodar: "últimos N meses" vira o `deMes` contado do mês de hoje.
 *
 * @example runnableShortcutInput('get_sales_by_month', { ultimosMeses: 3 }, '2027-02-10') // { deMes: '2026-12' }
 */
export function runnableShortcutInput(
  tool: string,
  input: unknown,
  today: string,
): unknown {
  if (tool !== 'get_sales_by_month' || !isToolInput(input)) return input;
  const { ultimosMeses, ...rest } = input;
  if (typeof ultimosMeses !== 'number') return input;
  return { ...rest, deMes: shiftMonth(today.slice(0, 7), 1 - ultimosMeses) };
}

const searchOf = (input: ToolInput): string | null =>
  typeof input.busca === 'string' ? input.busca : null;

/** Título com o período relativo; sem período na entrada, o padrão das respostas. */
function withPeriod(title: string, input: ToolInput): string {
  const preset = isPreset(input.periodo)
    ? input.periodo.preset
    : DEFAULT_PRESET;
  return `${title} · ${PRESET_LABELS[preset]}`;
}

const withSearch = (title: string, input: ToolInput): string => {
  const search = searchOf(input);
  return search ? `${title} de ${search}` : title;
};

const salesLabel = (input: ToolInput): string =>
  withPeriod(
    searchOf(input) ? withSearch('Vendas', input) : 'Vendas por produto',
    input,
  );

function monthlyLabel(input: ToolInput): string {
  if (input.desdeOInicio === true) return 'Vendas por mês · desde o início';
  const count = input.ultimosMeses;
  return typeof count === 'number'
    ? `Vendas por mês · últimos ${count} meses`
    : 'Vendas por mês';
}

/** "Últimas 2 compras" sem período vai desde o início: dizer "últimas 4 semanas" seria mentira. */
function pricesLabel(input: ToolInput): string {
  const count = input.ultimasCompras;
  if (typeof count !== 'number') {
    return withPeriod(withSearch('Preços', input), input);
  }
  const title = count === 1 ? 'Última compra' : `Últimas ${count} compras`;
  const label = withSearch(title, input);
  return isPreset(input.periodo) ? withPeriod(label, input) : label;
}

const costsLabel = (input: ToolInput): string =>
  withSearch(
    input.filtro === 'abaixo_da_meta'
      ? 'Lanches abaixo da meta'
      : 'Custos dos lanches',
    input,
  );

const LABELS: Record<string, (input: ToolInput) => string> = {
  get_product_sales: salesLabel,
  get_sales_by_month: monthlyLabel,
  get_stock_status: (input) => withSearch('Estoque', input),
  forecast_supply_order: (input) => withSearch('Quanto pedir', input),
  get_sales_summary: (input) => withPeriod('Resumo das vendas', input),
  get_sales_by_weekday: (input) =>
    withPeriod('Vendas por dia da semana', input),
  get_sales_breakdown: (input) =>
    withPeriod(
      input.por === 'bairro' ? 'Entregas por bairro' : 'Vendas por dia',
      input,
    ),
  get_top_products: (input) =>
    withPeriod(
      input.por === 'categoria' ? 'Vendas por categoria' : 'Mais vendidos',
      input,
    ),
  get_expenses_summary: (input) => withPeriod('Gastos por tipo', input),
  get_product_costs: costsLabel,
  get_supply_prices: pricesLabel,
  get_supply_consumption: (input) =>
    withPeriod(withSearch('Consumo', input), input),
};

/**
 * Rótulo padrão da pergunta salva (o cabeçalho do cartão sem as datas), até 40 letras.
 *
 * @example defaultShortcutLabel('get_product_sales', { busca: 'coca', periodo: { preset: 'esta_semana' } }) // 'Vendas de coca · esta semana'
 */
export function defaultShortcutLabel(tool: string, input: ToolInput): string {
  const label = LABELS[tool]?.(input) ?? 'Pergunta salva';
  if (label.length <= LABEL_MAX_LENGTH) return label;
  return `${label.slice(0, LABEL_MAX_LENGTH - 1).trimEnd()}…`;
}
