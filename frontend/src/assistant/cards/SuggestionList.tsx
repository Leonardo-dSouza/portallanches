import type { CardActions, CardOf } from './card-props';
import { OptionButton } from './OptionButton';

type SalesCard = CardOf<'product_sales'>;

const isSuggestion = (id: string): boolean => id.startsWith('suggest-');

function notFoundText(card: SalesCard, suggested: boolean): string {
  const what = card.query ? `"${card.query}"` : 'esses produtos';
  return suggested
    ? `Não achei ${what}; quis dizer:`
    : `Não achei ${what} nas vendas.`;
}

/**
 * Busca sem nenhum produto: as sugestões viram botões que refazem a consulta com aquele item.
 *
 * @example <SuggestionList card={emptyCard} index={0} onOption={refine} busy={false} />
 */
export function SuggestionList({
  card,
  ...actions
}: { card: SalesCard } & CardActions) {
  const suggestions = card.options.filter((option) => isSuggestion(option.id));
  return (
    <div className="card-notes">
      <p>{notFoundText(card, suggestions.length > 0)}</p>
      {suggestions.length > 0 && (
        <div className="card-option-row">
          {suggestions.map((option) => (
            <OptionButton key={option.id} option={option} {...actions} />
          ))}
        </div>
      )}
    </div>
  );
}
