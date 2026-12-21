import type { AnswerOption } from '../../api/assistant-card-types';
import type { CardActions } from './card-props';

/**
 * Botão de uma opção gravada no cartão ("Incluir Doce Cocada", "Leite em Pó"); desligado enquanto uma resposta corre.
 *
 * @example <OptionButton option={include} index={0} onOption={refine} busy={false} />
 */
export function OptionButton({
  option,
  index,
  onOption,
  busy,
}: { option: AnswerOption } & Omit<CardActions, 'today'>) {
  return (
    <button
      type="button"
      className="button-ghost button-sm card-option"
      disabled={busy}
      onClick={() => void onOption(index, option)}
    >
      {option.label}
    </button>
  );
}
