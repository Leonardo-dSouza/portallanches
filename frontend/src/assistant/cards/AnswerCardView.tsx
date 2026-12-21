import type { AnswerCard } from '../../api/assistant-card-types';
import { ForecastCard } from '../ForecastCard';
import { RefineChips } from '../RefineChips';
import { CalculationCard } from './CalculationCard';
import { fallbackCardText, type UnknownCard } from './card-text';
import type { CardActions, CardOf } from './card-props';
import { MonthlyTable } from './MonthlyTable';
import { CostTable, ExpenseTable, SummaryTable } from './MoneyReportTables';
import { PinButton } from './PinButton';
import { PurchasesTable } from './PurchasesTable';
import {
  CategoryTable,
  DailyTable,
  NeighborhoodTable,
  RankingTable,
  WeekdayTable,
} from './SalesReportTables';
import { SalesTable } from './SalesTable';
import { StockTable } from './StockTable';
import { SuggestionList } from './SuggestionList';
import { SupplyConsumptionTable, SupplyPriceTable } from './SupplyTable';

/** A versão de cartão que esta tela sabe desenhar; outra cai no texto (risco 11). */
const KNOWN_VERSION = 1;

const KNOWN_KINDS = new Set<string>([
  'product_sales',
  'monthly_sales',
  'stock',
  'forecast',
  'supply_prices',
  'supply_consumption',
  'calculation',
  'supply_purchases',
  'supply_not_found',
  'neighborhood_sales',
  'daily_sales',
  'product_ranking',
  'category_sales',
  'weekday_sales',
  'sales_summary',
  'expenses',
  'product_costs',
]);

/** A conta e o "não achei" não têm pergunta que se repete; todo o resto vira pergunta salva. */
const UNPINNABLE_KINDS = new Set<string>(['calculation', 'supply_not_found']);

function ForecastList({ card }: { card: CardOf<'forecast'> }) {
  return (
    <div className="forecast-cards">
      {card.rows.map((forecast) => (
        <ForecastCard key={forecast.supplyId} forecast={forecast} />
      ))}
    </div>
  );
}

type ReportKind =
  | 'neighborhood_sales'
  | 'daily_sales'
  | 'product_ranking'
  | 'category_sales'
  | 'weekday_sales'
  | 'sales_summary'
  | 'expenses'
  | 'product_costs';

/** As tabelas da Análise e dos Custos: só leitura, sem botão dentro. */
function ReportCard({ card }: { card: CardOf<ReportKind> }) {
  switch (card.kind) {
    case 'neighborhood_sales':
      return <NeighborhoodTable card={card} />;
    case 'daily_sales':
      return <DailyTable card={card} />;
    case 'product_ranking':
      return <RankingTable card={card} />;
    case 'category_sales':
      return <CategoryTable card={card} />;
    case 'weekday_sales':
      return <WeekdayTable card={card} />;
    case 'sales_summary':
      return <SummaryTable card={card} />;
    case 'expenses':
      return <ExpenseTable card={card} />;
    case 'product_costs':
      return <CostTable card={card} />;
  }
}

function KnownCard({ card, ...actions }: { card: AnswerCard } & CardActions) {
  switch (card.kind) {
    case 'product_sales':
      return <SalesTable card={card} {...actions} />;
    case 'monthly_sales':
      return <MonthlyTable card={card} />;
    case 'stock':
      return <StockTable card={card} {...actions} />;
    case 'forecast':
      return <ForecastList card={card} />;
    case 'supply_prices':
      return <SupplyPriceTable card={card} />;
    case 'supply_consumption':
      return <SupplyConsumptionTable card={card} />;
    case 'calculation':
      return <CalculationCard card={card} />;
    case 'supply_purchases':
      return <PurchasesTable card={card} />;
    case 'supply_not_found':
      return (
        <SuggestionList
          query={card.query}
          options={card.options}
          where="nos insumos"
          {...actions}
        />
      );
    default:
      return <ReportCard card={card} />;
  }
}

/**
 * Um cartão da resposta pelo seu `kind`; `kind` ou versão que a tela não conhece vira texto puro.
 *
 * @example <AnswerCardView card={card} index={0} onOption={refine} busy={false} today="2026-12-16" />
 */
export function AnswerCardView({
  card,
  ...actions
}: { card: AnswerCard } & CardActions) {
  const known = card.v === KNOWN_VERSION && KNOWN_KINDS.has(card.kind);
  return (
    <div className="answer-card">
      {known ? (
        <>
          <KnownCard card={card} {...actions} />
          <RefineChips card={card} {...actions} />
          {actions.onPin && !UNPINNABLE_KINDS.has(card.kind) && (
            <PinButton
              index={actions.index}
              busy={actions.busy}
              onPin={actions.onPin}
            />
          )}
        </>
      ) : (
        <pre className="card-fallback">
          {fallbackCardText(card as UnknownCard)}
        </pre>
      )}
    </div>
  );
}
