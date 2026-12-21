import type { AnswerOption } from '../../api/assistant-card-types';
import type { CardActions } from './card-props';
import { OptionButton } from './OptionButton';

interface SuggestionListProps extends CardActions {
  query: string | null;
  options: AnswerOption[];
  /** Onde se procurou: "nas vendas", "nos insumos". */
  where: string;
}

const isSuggestion = (id: string): boolean => id.startsWith('suggest-');

function notFoundText(
  { query, where }: SuggestionListProps,
  suggested: boolean,
): string {
  const what = query ? `"${query}"` : 'esses produtos';
  return suggested
    ? `Não achei ${what}; quis dizer:`
    : `Não achei ${what} ${where}.`;
}

/**
 * Busca sem nenhum achado: as sugestões viram botões que refazem a consulta com aquele item.
 *
 * @example <SuggestionList query="leite ninho" options={card.options} where="nos insumos" index={0} onOption={refine} busy={false} today="2026-12-16" />
 */
export function SuggestionList(props: SuggestionListProps) {
  const { query: _query, where: _where, options, ...actions } = props;
  const suggestions = options.filter((option) => isSuggestion(option.id));
  return (
    <div className="card-notes">
      <p>{notFoundText(props, suggestions.length > 0)}</p>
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
