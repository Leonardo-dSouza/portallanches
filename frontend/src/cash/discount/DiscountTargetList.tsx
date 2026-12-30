import { centsToMoney, formatMoney } from '../../api/money';
import type { DiscountTarget } from './discount-choice';
import { discountNote, minusMoney } from './discount-labels';
import type { DiscountDraft } from './use-discount-draft';

function TargetKey({
  target,
  pressed,
  onSelect,
}: {
  target: DiscountTarget;
  pressed: boolean;
  onSelect(): void;
}) {
  const { discount, discountCents } = target;
  return (
    <li>
      <button
        type="button"
        className="toggle-key discount-target"
        aria-pressed={pressed}
        onClick={onSelect}
      >
        <span className="discount-target-name">{target.name}</span>
        <span className="discount-target-value">
          {formatMoney(centsToMoney(target.grossCents))}
        </span>
        {discount && discountCents > 0 && (
          <span className="discount-target-note">
            {discountNote(discount.kind, discountCents)}
          </span>
        )}
      </button>
    </li>
  );
}

/** O alvo antes e depois, o que sai e o total do pedido. */
function DiscountResult({ draft }: { draft: DiscountDraft }) {
  const { preview, pending } = draft;
  const { grossCents, discountCents, name } = preview.target;
  const after = grossCents - discountCents;
  return (
    <dl className="discount-result" aria-label="Como fica">
      <dt>{name}</dt>
      <dd>
        {discountCents > 0 && <s>{formatMoney(centsToMoney(grossCents))}</s>}{' '}
        {formatMoney(centsToMoney(after))}
      </dd>
      <dt>Desconto</dt>
      <dd>{discountCents > 0 ? minusMoney(discountCents) : 'nenhum'}</dd>
      <dt className="discount-result-total">
        {pending ? 'Total ao aplicar' : 'Total do pedido'}
      </dt>
      <dd className="discount-result-total">
        {formatMoney(centsToMoney(preview.totals.totalCents))}
      </dd>
    </dl>
  );
}

/**
 * A coluna da esquerda da janela: onde o desconto cai, com o que cada item já tem, e a conta.
 *
 * @example <DiscountTargetList draft={draft} />
 */
export function DiscountTargetList({ draft }: { draft: DiscountDraft }) {
  return (
    <section className="discount-where">
      <h3>Desconto em</h3>
      <ul className="discount-targets">
        {draft.targets.map((target) => (
          <TargetKey
            key={target.id}
            target={target}
            pressed={target.id === draft.target.id}
            onSelect={() => draft.selectTarget(target.id)}
          />
        ))}
      </ul>
      <DiscountResult draft={draft} />
    </section>
  );
}
