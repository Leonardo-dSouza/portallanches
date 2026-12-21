import { formatMoney } from '../../api/money';
import type { MonthRow, MonthTotal } from '../../api/assistant-card-types';
import { monthName } from './card-format';
import type { CardOf } from './card-props';
import { CardTable } from './CardTable';

const COLUMNS = [
  { label: 'Mês' },
  { label: 'Pedidos', numeric: true },
  { label: 'Vendido', numeric: true },
];

function TotalCells({ label, total }: { label: string; total: MonthTotal }) {
  return (
    <>
      <th scope="row">{label}</th>
      <td className="num">{total.orders}</td>
      <td className="num">{formatMoney(total.revenue)}</td>
    </>
  );
}

const MONTH_LIST = new Intl.ListFormat('pt-BR', { type: 'conjunction' });

function averageNote(card: CardOf<'monthly_sales'>): string | null {
  const average = card.closedMonthsAverage;
  if (!average) return null;
  const months = MONTH_LIST.format(card.averagedMonths.map(monthName));
  return `Média dos meses fechados (${months}): ${formatMoney(average.revenue)} · ${average.orders} pedidos`;
}

/**
 * Série por mês: pedidos e faturamento de cada mês, total no rodapé e a média dos meses fechados embaixo.
 *
 * @example <MonthlyTable card={card} />
 */
export function MonthlyTable({ card }: { card: CardOf<'monthly_sales'> }) {
  const note = averageNote(card);
  return (
    <>
      <CardTable
        title="Vendas por mês"
        subtitle={card.clamped ? 'só os últimos 13 meses' : null}
        columns={COLUMNS}
        rows={card.rows}
        rowKey={(row: MonthRow) => row.month}
        renderRow={(row) => (
          <TotalCells label={monthName(row.month)} total={row} />
        )}
        footer={<TotalCells label="Total" total={card.total} />}
      />
      {note && <p className="card-notes">{note}</p>}
    </>
  );
}
