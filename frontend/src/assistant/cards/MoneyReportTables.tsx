// Tabelas de dinheiro (Etapa 1.6): resumo comparado, gastos por tipo e custos dos lanches.
import type {
  ProductCostLine,
  SalesFigures,
} from '../../api/assistant-card-types';
import { formatMoney } from '../../api/money';
import { formatDayMonth } from '../../history/date-keys';
import { formatChange, formatDecimal, periodSubtitle } from './card-format';
import type { CardOf } from './card-props';
import { CardTable } from './CardTable';
import { CountCells } from './SalesReportTables';

type SummaryCard = CardOf<'sales_summary'>;

interface Figure {
  key: keyof SummaryCard['changePercent'];
  label: string;
  show: (totals: SalesFigures) => string;
}

const FIGURES: Figure[] = [
  {
    key: 'revenue',
    label: 'Faturamento',
    show: (totals) => formatMoney(totals.revenue),
  },
  { key: 'orders', label: 'Pedidos', show: (totals) => String(totals.orders) },
  {
    key: 'averageTicket',
    label: 'Ticket médio',
    show: (totals) => formatMoney(totals.averageTicket),
  },
  {
    key: 'deliveries',
    label: 'Entregas',
    show: (totals) => String(totals.deliveries),
  },
];

function FigureCells({ figure, card }: { figure: Figure; card: SummaryCard }) {
  return (
    <>
      <th scope="row">{figure.label}</th>
      <td className="num">{figure.show(card.totals)}</td>
      <td className="num">{figure.show(card.previous.totals)}</td>
      <td className="num">{formatChange(card.changePercent[figure.key])}</td>
    </>
  );
}

/**
 * O período ao lado do anterior, com a variação; o iFood fica à parte, como na Análise.
 *
 * @example <SummaryTable card={card} />
 */
export function SummaryTable({ card }: { card: SummaryCard }) {
  const { previous, ifood } = card;
  return (
    <>
      <CardTable
        title="Resumo das vendas"
        subtitle={periodSubtitle(card.period)}
        columns={[
          { label: '' },
          { label: 'Agora', numeric: true },
          { label: 'Antes', numeric: true },
          { label: 'Variação', numeric: true },
        ]}
        rows={FIGURES}
        rowKey={(figure) => figure.key}
        renderRow={(figure) => <FigureCells figure={figure} card={card} />}
      />
      <div className="card-notes">
        <p>
          {`Antes: ${formatDayMonth(previous.from)} a ${formatDayMonth(previous.to)}.`}
        </p>
        {ifood.orders > 0 && (
          <p>
            {`iFood (à parte): ${ifood.orders} pedidos · ${formatMoney(ifood.gross)} bruto · ${formatMoney(ifood.net)} líquido`}
          </p>
        )}
      </div>
    </>
  );
}

/**
 * Todos os tipos de gasto do período, do maior ao menor; o motoboy não entra na soma.
 *
 * @example <ExpenseTable card={card} />
 */
export function ExpenseTable({ card }: { card: CardOf<'expenses'> }) {
  const { total, motoboy } = card;
  return (
    <>
      <CardTable
        title="Gastos por tipo"
        subtitle={periodSubtitle(card.period)}
        columns={[
          { label: 'Tipo' },
          { label: 'Lançamentos', numeric: true },
          { label: 'Total', numeric: true },
        ]}
        rows={card.rows}
        rowKey={(row) => row.name}
        renderRow={(row) => (
          <CountCells name={row.name} count={row.count} money={row.total} />
        )}
        footer={
          <CountCells name="Total" count={total.count} money={total.total} />
        }
        empty="Nenhum gasto lançado no período."
      />
      {Number(motoboy.totalCost) > 0 && (
        <p className="card-notes">
          {`Motoboys (à parte): ${formatMoney(motoboy.totalCost)} (diárias ${formatMoney(motoboy.dailyRates)}, taxas ${formatMoney(motoboy.deliveryFees)})`}
        </p>
      )}
    </>
  );
}

function CostCells({ row }: { row: ProductCostLine }) {
  return (
    <>
      <th scope="row">
        {row.name}
        {row.belowTarget && <span className="card-flag">abaixo da meta</span>}
        {!row.cmvComplete && (
          <span className="card-flag">custo incompleto</span>
        )}
      </th>
      <td className="num">
        {row.salePrice ? formatMoney(row.salePrice) : '—'}
      </td>
      <td className="num">{formatMoney(row.cmv)}</td>
      <td className="num">
        {row.marginPercent ? `${formatDecimal(row.marginPercent)}%` : '—'}
      </td>
    </>
  );
}

/**
 * Custo e margem de cada lanche, da pior margem à melhor.
 *
 * @example <CostTable card={card} />
 */
export function CostTable({ card }: { card: CardOf<'product_costs'> }) {
  const title = card.onlyBelowTarget
    ? 'Lanches abaixo da meta'
    : 'Custos dos lanches';
  return (
    <>
      <CardTable
        title={title}
        subtitle={card.query}
        columns={[
          { label: 'Lanche' },
          { label: 'Preço', numeric: true },
          { label: 'Custo', numeric: true },
          { label: 'Margem', numeric: true },
        ]}
        rows={card.rows}
        rowKey={(row) => row.id}
        renderRow={(row) => <CostCells row={row} />}
      />
      {card.similarCount > 0 && (
        <p className="card-notes">
          {`+${card.similarCount} parecidos fora da tabela`}
        </p>
      )}
    </>
  );
}
