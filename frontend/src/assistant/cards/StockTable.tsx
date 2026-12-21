import type { StockCardRow, StockFlags } from '../../api/assistant-card-types';
import { formatDayMonth } from '../../history/date-keys';
import { formatCount } from '../forecast-rows';
import { withUnit } from './card-format';
import type { CardActions, CardOf } from './card-props';
import { CardTable } from './CardTable';
import { LeftOutNote } from './CardFootnotes';

const COLUMNS = [
  { label: 'Insumo' },
  { label: 'Quantidade', numeric: true },
  { label: 'Validade', numeric: true },
];

const FLAG_TEXTS: [keyof StockFlags, string][] = [
  ['expired', 'vencido'],
  ['expiringSoon', 'vence logo'],
  ['belowMin', 'abaixo do mínimo'],
  ['outOfStock', 'sem estoque'],
  ['oversold', 'vendeu mais que o estoque'],
];

function amountText(row: StockCardRow): string {
  const minimum = row.minStock
    ? ` (mín. ${formatCount(Number(row.minStock))})`
    : '';
  return `${withUnit(row.quantity ?? 0, row.countUnit)}${minimum}`;
}

function StockCells({ row }: { row: StockCardRow }) {
  const flags = FLAG_TEXTS.filter(([flag]) => row.flags[flag]);
  return (
    <>
      <th scope="row">
        {row.name}
        {flags.map(([flag, text]) => (
          <span key={flag} className="card-flag">
            {text}
          </span>
        ))}
      </th>
      {row.tracked ? (
        <>
          <td className="num">{amountText(row)}</td>
          <td className="num">
            {row.nextExpiry ? formatDayMonth(row.nextExpiry) : '—'}
          </td>
        </>
      ) : (
        <td colSpan={2}>sem controle de estoque</td>
      )}
    </>
  );
}

/**
 * Estoque dos insumos achados: saldo com o mínimo, próxima validade e os avisos; sem controle aparece como tal.
 *
 * @example <StockTable card={card} index={0} onOption={refine} busy={false} />
 */
export function StockTable({
  card,
  ...actions
}: { card: CardOf<'stock'> } & CardActions) {
  return (
    <>
      <CardTable
        title="Estoque"
        columns={COLUMNS}
        rows={card.rows}
        rowKey={(row) => row.supplyId}
        renderRow={(row) => <StockCells row={row} />}
      />
      <div className="card-notes">
        <LeftOutNote items={card.leftOut} card={card} {...actions} />
      </div>
    </>
  );
}
