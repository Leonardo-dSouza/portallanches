import { formatMoney } from '../../api/money';
import type { ProductSalesRow } from '../../api/assistant-card-types';
import { periodDates } from './card-format';
import type { CardActions, CardOf } from './card-props';
import { CardTable } from './CardTable';
import { SalesFootnotes } from './CardFootnotes';
import { SuggestionList } from './SuggestionList';

const COLUMNS = [
  { label: 'Produto' },
  { label: 'Qtd', numeric: true },
  { label: 'Vendido', numeric: true },
];

const productName = (row: ProductSalesRow): string =>
  row.active ? row.name : `${row.name} (fora do cardápio)`;

function SalesCells({ row }: { row: ProductSalesRow }) {
  return (
    <>
      <th scope="row">{productName(row)}</th>
      <td className="num">{row.quantity}</td>
      <td className="num">{formatMoney(row.revenue)}</td>
    </>
  );
}

type SalesCard = CardOf<'product_sales'>;

const titleOf = (card: SalesCard): string =>
  card.query ? `Vendas de ${card.query}` : 'Vendas por produto';

/**
 * "Quantas cocas vendi?": produtos achados com quantidade e valor, total no rodapé e as notas embaixo; sem nada
 * achado, "Não achei; quis dizer…".
 *
 * @example <SalesTable card={card} index={0} onOption={refine} busy={false} />
 */
export function SalesTable({
  card,
  ...actions
}: { card: SalesCard } & CardActions) {
  if (card.rows.length === 0)
    return (
      <SuggestionList
        query={card.query}
        options={card.options}
        where="nas vendas"
        {...actions}
      />
    );
  return (
    <>
      <CardTable
        title={titleOf(card)}
        subtitle={`${card.period.label} · ${periodDates(card.period)}`}
        columns={COLUMNS}
        rows={card.rows}
        rowKey={(row) => row.id}
        renderRow={(row) => <SalesCells row={row} />}
        footer={
          <>
            <th scope="row">Total</th>
            <td className="num">{card.total.quantity}</td>
            <td className="num">{formatMoney(card.total.revenue)}</td>
          </>
        }
      />
      <SalesFootnotes card={card} {...actions} />
    </>
  );
}
