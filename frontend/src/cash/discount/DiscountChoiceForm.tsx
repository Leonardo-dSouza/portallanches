import {
  BadgePercent,
  Check,
  Gift,
  Receipt,
  Tag,
  Trash2,
  type LucideIcon,
} from 'lucide-react';
import { useId, type FormEvent } from 'react';
import type { DiscountKind } from '../../api/types';
import { FormError } from '../../components/FormError';
import { TextField } from '../../components/TextField';
import { costHint } from './discount-choice';
import type { DiscountDraft } from './use-discount-draft';

const KINDS: { kind: DiscountKind; label: string; Icon: LucideIcon }[] = [
  { kind: 'CLOSE_AT', label: 'Fechar por R$', Icon: Tag },
  { kind: 'PERCENT', label: 'Porcentagem', Icon: BadgePercent },
  { kind: 'COST', label: 'Preço de custo', Icon: Receipt },
  { kind: 'GIFT', label: 'Brinde', Icon: Gift },
];

const MAX_REASON_LENGTH = 200;

function KindKeys({ draft }: { draft: DiscountDraft }) {
  const onOrder = draft.target.id === 'order';
  return (
    <div className="discount-kinds" role="group" aria-label="Como">
      {KINDS.map(({ kind, label, Icon }) => (
        <button
          key={kind}
          type="button"
          className="toggle-key toggle-key-brand"
          aria-pressed={draft.kind === kind}
          // O custo é por unidade: no pedido todo ele não tem sentido.
          disabled={kind === 'COST' && onOrder}
          onClick={() => draft.selectKind(kind)}
        >
          <Icon aria-hidden />
          {label}
        </button>
      ))}
    </div>
  );
}

function valueLabel(kind: DiscountKind, onOrder: boolean): string {
  if (kind === 'PERCENT') return 'Porcentagem (%)';
  if (kind === 'COST') return 'Preço por unidade';
  return onOrder ? 'Total que o cliente paga' : 'Valor final do item';
}

/** O valor que o tipo pede; o brinde e a janela recém-aberta só explicam. */
function ValueField({ draft }: { draft: DiscountDraft }) {
  const { kind, target } = draft;
  if (kind === null)
    return <p className="hint">Escolha como dar o desconto.</p>;
  const onOrder = target.id === 'order';
  if (kind === 'GIFT')
    return (
      <p className="hint">
        {onOrder ? 'Todos os itens saem' : 'O item sai'} por R$ 0,00. A taxa de
        entrega continua.
      </p>
    );
  return (
    <>
      <TextField
        // Trocar o tipo ou o alvo leva o cursor ao campo dele.
        key={`${kind}-${target.id}`}
        label={valueLabel(kind, onOrder)}
        inputMode="decimal"
        autoComplete="off"
        autoFocus
        value={draft.text}
        onChange={draft.setText}
      />
      {kind === 'COST' && <p className="hint">{costHint(draft.cost)}</p>}
    </>
  );
}

function ChoiceKeys({ draft }: { draft: DiscountDraft }) {
  const blocked =
    draft.choice.status !== 'ready' || draft.preview.problem !== null;
  return (
    <div className="discount-choice-keys">
      <button
        type="submit"
        className="button"
        disabled={blocked || !draft.pending}
      >
        <Check aria-hidden />
        Aplicar
      </button>
      {draft.target.discount && (
        <button
          type="button"
          className="button button-secondary"
          onClick={draft.remove}
        >
          <Trash2 aria-hidden />
          Tirar
        </button>
      )}
    </div>
  );
}

interface DiscountChoiceFormProps {
  draft: DiscountDraft;
  reason: string;
  onReasonChange(reason: string): void;
}

/**
 * A coluna da direita: como é o desconto, o valor, o motivo (um por pedido) e o Aplicar, que
 * mantém a janela aberta para o próximo item.
 *
 * @example <DiscountChoiceForm draft={draft} reason="" onReasonChange={setReason} />
 */
export function DiscountChoiceForm(props: DiscountChoiceFormProps) {
  const { draft, reason, onReasonChange } = props;
  const headingId = useId();
  const { choice, preview } = draft;
  const problem =
    choice.status === 'problem' ? choice.message : preview.problem;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    // O evento do React sobe pela árvore de componentes até a comanda.
    event.stopPropagation();
    draft.apply();
  };
  return (
    <form
      className="discount-how"
      aria-labelledby={headingId}
      onSubmit={submit}
    >
      <h3 id={headingId}>Como</h3>
      <KindKeys draft={draft} />
      <ValueField draft={draft} />
      <FormError message={problem} />
      <ChoiceKeys draft={draft} />
      <TextField
        label="Motivo do pedido (opcional)"
        maxLength={MAX_REASON_LENGTH}
        value={reason}
        onChange={onReasonChange}
      />
    </form>
  );
}
