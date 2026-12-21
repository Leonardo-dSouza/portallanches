import type { AnswerCard } from '../../api/assistant-card-types';
import { ForecastCard } from '../ForecastCard';
import { RefineChips } from '../RefineChips';
import { CalculationCard } from './CalculationCard';
import { fallbackCardText, type UnknownCard } from './card-text';
import type { CardActions, CardOf } from './card-props';
import { MonthlyTable } from './MonthlyTable';
import { PinButton } from './PinButton';
import { SalesTable } from './SalesTable';
import { StockTable } from './StockTable';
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
]);

/** Cartões que viram pergunta salva (spec, seção 13). */
const PINNABLE_KINDS = new Set<string>([
  'product_sales',
  'stock',
  'forecast',
  'monthly_sales',
]);

function ForecastList({ card }: { card: CardOf<'forecast'> }) {
  return (
    <div className="forecast-cards">
      {card.rows.map((forecast) => (
        <ForecastCard key={forecast.supplyId} forecast={forecast} />
      ))}
    </div>
  );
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
          {actions.onPin && PINNABLE_KINDS.has(card.kind) && (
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
