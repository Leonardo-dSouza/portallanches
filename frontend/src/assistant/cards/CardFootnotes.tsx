import { formatMoney } from '../../api/money';
import type { ItemRef } from '../../api/assistant-card-types';
import type { CardActions, CardOf } from './card-props';
import { OptionButton } from './OptionButton';

type SalesCard = CardOf<'product_sales'>;

const names = (items: ItemRef[]): string =>
  items.map((item) => item.name).join(', ');

function comboText(card: SalesCard): string | null {
  if (card.inCombos.length === 0) return null;
  const parts = card.inCombos.map((line) => {
    const row = card.rows.find((entry) => entry.id === line.productId);
    const name = row?.name ?? `Produto ${line.productId}`;
    return `${name} ${line.quantity} un (${line.combos.join(', ')})`;
  });
  return `Dentro de combos: ${parts.join('; ')}`;
}

function salesNotes(card: SalesCard): string[] {
  const { ifood, similarCount } = card;
  const notes = [
    ifood &&
      `iFood (à parte): ${ifood.quantity} un · ${formatMoney(ifood.revenue)} bruto`,
    comboText(card),
    similarCount > 0 && `+${similarCount} parecidos fora da tabela`,
  ];
  return notes.filter((note): note is string => Boolean(note));
}

/**
 * "Deixei de fora: …" com o botão "Incluir" gravado no cartão (sem botão, só a nota).
 *
 * @example <LeftOutNote items={[cocada]} card={card} index={0} onOption={refine} busy={false} />
 */
export function LeftOutNote({
  items,
  card,
  ...actions
}: {
  items: ItemRef[];
  card: { options: CardOf<'stock'>['options'] };
} & CardActions) {
  if (items.length === 0) return null;
  const include = card.options.find(
    (option) => option.kind === 'include' && option.id === 'include',
  );
  return (
    <p>
      Deixei de fora: {names(items)}.{' '}
      {include && <OptionButton option={include} {...actions} />}
    </p>
  );
}

/**
 * Notas embaixo da tabela de vendas: iFood à parte, dentro de combos, parecidos de fora e "Deixei de fora".
 *
 * @example <SalesFootnotes card={card} index={0} onOption={refine} busy={false} />
 */
export function SalesFootnotes({
  card,
  ...actions
}: { card: SalesCard } & CardActions) {
  return (
    <div className="card-notes">
      {salesNotes(card).map((note) => (
        <p key={note}>{note}</p>
      ))}
      <LeftOutNote items={card.leftOut} card={card} {...actions} />
    </div>
  );
}
