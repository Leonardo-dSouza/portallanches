import { useState } from 'react';
import type { AnswerCard, AnswerOption } from '../api/assistant-card-types';
import type { CardActions } from './cards/card-props';
import { CustomPeriodDialog } from './CustomPeriodDialog';
import { activePeriodId, optionLabel } from './option-label';

type RememberOption = Extract<AnswerOption, { kind: 'remember_alias' }>;

const isPeriodChip = (option: AnswerOption): boolean =>
  option.kind === 'period' || option.kind === 'custom_period';

const isRemember = (option: AnswerOption): option is RememberOption =>
  option.kind === 'remember_alias';

interface PeriodChipsProps extends CardActions {
  card: AnswerCard;
  options: AnswerOption[];
}

/** Uma tecla por período; a do cartão fica apertada. "Outro período…" abre o diálogo de datas. */
function PeriodChips({ card, options, ...actions }: PeriodChipsProps) {
  const { index, onOption, busy, today } = actions;
  const [custom, setCustom] = useState<AnswerOption | null>(null);
  const active = activePeriodId(card);
  return (
    <div role="group" aria-label="Período" className="refine-chips">
      <span aria-hidden className="refine-label">
        Período:
      </span>
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          className="toggle-key toggle-key-sm toggle-key-brand"
          aria-pressed={
            option.kind === 'period' ? option.id === active : undefined
          }
          disabled={busy}
          onClick={() =>
            option.kind === 'custom_period'
              ? setCustom(option)
              : void onOption(index, option)
          }
        >
          {optionLabel(option, today)}
        </button>
      ))}
      {custom && (
        <CustomPeriodDialog
          today={today}
          onClose={() => setCustom(null)}
          onConfirm={(range) => {
            setCustom(null);
            void onOption(index, custom, { de: range.from, ate: range.to });
          }}
        />
      )}
    </div>
  );
}

/** "Lembrar que leite ninho é Leite em Pó": o segundo clique do dono grava o apelido; depois fica marcado. */
function RememberButton({
  option,
  ...actions
}: { option: RememberOption } & CardActions) {
  const [remembered, setRemembered] = useState(false);
  const remember = async () => {
    if (await actions.onOption(actions.index, option)) setRemembered(true);
  };
  return (
    <button
      type="button"
      className="button-ghost button-sm"
      disabled={actions.busy || remembered}
      onClick={() => void remember()}
    >
      {remembered ? `Lembrado: ${option.alias}` : option.label}
    </button>
  );
}

/**
 * Botões de refino de um cartão (período, outro período e "Lembrar que…"); "Incluir" fica nas notas do cartão.
 *
 * @example <RefineChips card={card} index={0} onOption={refine} busy={false} today="2026-12-16" />
 */
export function RefineChips({
  card,
  ...actions
}: { card: AnswerCard } & CardActions) {
  const periods = card.options.filter(isPeriodChip);
  const remembers = card.options.filter(isRemember);
  return (
    <>
      {periods.length > 0 && (
        <PeriodChips card={card} options={periods} {...actions} />
      )}
      {remembers.map((option) => (
        <RememberButton key={option.id} option={option} {...actions} />
      ))}
    </>
  );
}
