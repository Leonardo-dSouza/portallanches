import { formatMoney } from '../../api/money';
import type {
  PaidLine,
  SupplyConsumptionRow,
  SupplyPriceRow,
} from '../../api/assistant-card-types';
import { formatDayMonth } from '../../history/date-keys';
import { periodDates, withUnit } from './card-format';
import type { CardOf } from './card-props';
import { CardTable } from './CardTable';

const PRICE_COLUMNS = [
  { label: 'Insumo' },
  { label: 'Último', numeric: true },
  { label: 'Mais barato', numeric: true },
  { label: 'Média', numeric: true },
];

const CONSUMPTION_COLUMNS = [
  { label: 'Insumo' },
  { label: 'Consumo', numeric: true },
  { label: 'Noites abertas', numeric: true },
];

const perUnit = (money: string, unit: string): string =>
  `${formatMoney(money)}/${unit}`;

const paidText = (line: PaidLine, unit: string): string =>
  `${perUnit(line.paidPerUnit, unit)} em ${formatDayMonth(line.issuedAt)}`;

/** O texto da nota (produto e fornecedor como a SEFAZ escreveu) fica fora: o nome é o do cadastro. */
function PriceCells({ row }: { row: SupplyPriceRow }) {
  const unit = row.countUnit;
  return (
    <>
      <th scope="row">{row.supplyName}</th>
      <td className="num">{paidText(row.last, unit)}</td>
      <td className="num">{paidText(row.cheapest, unit)}</td>
      <td className="num">
        {row.averagePerUnit ? perUnit(row.averagePerUnit, unit) : '—'}
      </td>
    </>
  );
}

function ConsumptionCells({ row }: { row: SupplyConsumptionRow }) {
  return (
    <>
      <th scope="row">{row.supplyName}</th>
      <td className="num">{withUnit(row.total, row.countUnit)}</td>
      <td className="num">{row.openNights}</td>
    </>
  );
}

const subtitleOf = (card: { period: CardOf<'supply_prices'>['period'] }) =>
  `${card.period.label} · ${periodDates(card.period)}`;

/**
 * Preços pagos por insumo no período: último, mais barato (com a data) e a média por unidade.
 *
 * @example <SupplyPriceTable card={card} />
 */
export function SupplyPriceTable({ card }: { card: CardOf<'supply_prices'> }) {
  return (
    <CardTable
      title="Preços pagos"
      subtitle={subtitleOf(card)}
      columns={PRICE_COLUMNS}
      rows={card.rows}
      rowKey={(row) => row.supplyId}
      renderRow={(row) => <PriceCells row={row} />}
    />
  );
}

/**
 * Consumo por insumo no período e em quantas noites abertas.
 *
 * @example <SupplyConsumptionTable card={card} />
 */
export function SupplyConsumptionTable({
  card,
}: {
  card: CardOf<'supply_consumption'>;
}) {
  return (
    <CardTable
      title="Consumo"
      subtitle={subtitleOf(card)}
      columns={CONSUMPTION_COLUMNS}
      rows={card.rows}
      rowKey={(row) => row.supplyId}
      renderRow={(row) => <ConsumptionCells row={row} />}
    />
  );
}
