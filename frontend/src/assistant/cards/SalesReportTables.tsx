// Tabelas que cobrem a tela Análise (Etapa 1.6): bairros, dia a dia, mais vendidos, categorias e dias da semana.
import { formatMoney } from '../../api/money';
import { formatDayMonth } from '../../history/date-keys';
import { weekdayLabel } from '../forecast-rows';
import { formatDecimal, periodSubtitle } from './card-format';
import type { CardOf } from './card-props';
import { CardTable } from './CardTable';

const NO_SALES = 'Nenhuma venda no período.';

const quantityColumns = (label: string) => [
  { label },
  { label: 'Qtd', numeric: true },
  { label: 'Vendido', numeric: true },
];

interface CountCellsProps {
  name: string;
  count: number;
  money: string;
}

/** Nome, contagem e dinheiro: a linha mais comum dos relatórios. */
export function CountCells({ name, count, money }: CountCellsProps) {
  return (
    <>
      <th scope="row">{name}</th>
      <td className="num">{count}</td>
      <td className="num">{formatMoney(money)}</td>
    </>
  );
}

/** @example <NeighborhoodTable card={card} /> */
export function NeighborhoodTable({
  card,
}: {
  card: CardOf<'neighborhood_sales'>;
}) {
  return (
    <>
      <CardTable
        title="Entregas por bairro"
        subtitle={periodSubtitle(card.period)}
        columns={[
          { label: 'Bairro' },
          { label: 'Entregas', numeric: true },
          { label: 'Vendido', numeric: true },
        ]}
        rows={card.rows}
        rowKey={(row) => row.neighborhood}
        renderRow={(row) => (
          <CountCells
            name={row.neighborhood}
            count={row.deliveries}
            money={row.revenue}
          />
        )}
        empty="Nenhuma entrega no período."
      />
      {card.rows.length > 0 && (
        <p className="card-notes">Entregas no período: {card.deliveries}</p>
      )}
    </>
  );
}

/** @example <DailyTable card={card} /> */
export function DailyTable({ card }: { card: CardOf<'daily_sales'> }) {
  const { total } = card;
  return (
    <CardTable
      title="Vendas por dia"
      subtitle={periodSubtitle(card.period)}
      columns={[
        { label: 'Noite' },
        { label: 'Pedidos', numeric: true },
        { label: 'Vendido', numeric: true },
      ]}
      rows={card.rows}
      rowKey={(row) => row.businessDate}
      renderRow={(row) => (
        <CountCells
          name={`${formatDayMonth(row.businessDate)} ${weekdayLabel(row.weekday)}`}
          count={row.orders}
          money={row.revenue}
        />
      )}
      footer={
        <CountCells name="Total" count={total.orders} money={total.revenue} />
      }
      empty={NO_SALES}
    />
  );
}

/** @example <RankingTable card={card} /> */
export function RankingTable({ card }: { card: CardOf<'product_ranking'> }) {
  return (
    <CardTable
      title="Mais vendidos"
      subtitle={periodSubtitle(card.period)}
      columns={quantityColumns('Produto')}
      rows={card.rows}
      rowKey={(row) => `${row.categoryName}|${row.name}`}
      renderRow={(row) => (
        <CountCells name={row.name} count={row.quantity} money={row.revenue} />
      )}
      empty={NO_SALES}
    />
  );
}

/** @example <CategoryTable card={card} /> */
export function CategoryTable({ card }: { card: CardOf<'category_sales'> }) {
  return (
    <CardTable
      title="Vendas por categoria"
      subtitle={periodSubtitle(card.period)}
      columns={quantityColumns('Categoria')}
      rows={card.rows}
      rowKey={(row) => row.categoryName}
      renderRow={(row) => (
        <CountCells
          name={row.categoryName}
          count={row.quantity}
          money={row.revenue}
        />
      )}
      empty={NO_SALES}
    />
  );
}

/**
 * Média por noite aberta de cada dia da semana (noite sem expediente fora).
 *
 * @example <WeekdayTable card={card} />
 */
export function WeekdayTable({ card }: { card: CardOf<'weekday_sales'> }) {
  return (
    <CardTable
      title="Vendas por dia da semana"
      subtitle={`${periodSubtitle(card.period)} · média por noite`}
      columns={[
        { label: 'Dia' },
        { label: 'Noites', numeric: true },
        { label: 'Pedidos', numeric: true },
        { label: 'Vendido', numeric: true },
      ]}
      rows={card.rows}
      rowKey={(row) => row.weekday}
      renderRow={(row) => (
        <>
          <th scope="row">{weekdayLabel(row.weekday)}</th>
          <td className="num">{row.nights}</td>
          <td className="num">{formatDecimal(row.averageOrders)}</td>
          <td className="num">{formatMoney(row.averageRevenue)}</td>
        </>
      )}
      empty={NO_SALES}
    />
  );
}
