import type {
  PaidLine,
  SupplyConsumptionRow,
  SupplyPriceRow,
} from '../../api/assistant-card-types';
import { noteDate, perUnit, periodSubtitle, withUnit } from './card-format';
import type { CardOf } from './card-props';
import { CardTable } from './CardTable';

/** "Menor pago" toma o lugar de "Mais barato" quando o cartão o traz: as duas juntas confundem e não cabem. */
const priceColumns = (hasLowest: boolean) => [
  { label: 'Insumo' },
  { label: 'Último', numeric: true },
  { label: hasLowest ? 'Menor pago' : 'Mais barato', numeric: true },
  { label: 'Média', numeric: true },
];

const CONSUMPTION_COLUMNS = [
  { label: 'Insumo' },
  { label: 'Consumo', numeric: true },
  { label: 'Noites abertas', numeric: true },
];

function PaidText({ line, unit }: { line: PaidLine; unit: string }) {
  return (
    <>
      {perUnit(line.paidPerUnit, unit)}
      <span className="card-price-date">{` em ${noteDate(line.issuedAt)}`}</span>
    </>
  );
}

/** Menor preço pago com a data e o mercado; o cartão da Etapa 1.5 só tem o mais barato entre as últimas compras. */
function LowestCell({ row }: { row: SupplyPriceRow }) {
  const { lowest, countUnit } = row;
  if (!lowest)
    return (
      <td className="num">
        <PaidText line={row.cheapest} unit={countUnit} />
      </td>
    );
  return (
    <td className="num">
      {perUnit(lowest.paidPerUnit, countUnit)}
      <span className="card-subtitle whitespace-normal">
        {`${noteDate(lowest.issuedAt)} · ${lowest.textoDeTerceiro.fornecedor}`}
      </span>
    </td>
  );
}

/**
 * O produto como a SEFAZ escreveu fica fora: o nome é o do cadastro. O mercado aparece só no menor pago, que
 * responde "onde foi mais barato".
 */
function PriceCells({ row }: { row: SupplyPriceRow }) {
  const unit = row.countUnit;
  return (
    <>
      <th scope="row">{row.supplyName}</th>
      <td className="num">
        <PaidText line={row.last} unit={unit} />
      </td>
      <LowestCell row={row} />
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

/**
 * Preços pagos por insumo no período: último, menor pago (com a data e o mercado) e a média por unidade.
 *
 * @example <SupplyPriceTable card={card} />
 */
export function SupplyPriceTable({ card }: { card: CardOf<'supply_prices'> }) {
  const hasLowest = card.rows.some((row) => row.lowest);
  return (
    <CardTable
      title="Preços pagos"
      subtitle={periodSubtitle(card.period)}
      columns={priceColumns(hasLowest)}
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
      subtitle={periodSubtitle(card.period)}
      columns={CONSUMPTION_COLUMNS}
      rows={card.rows}
      rowKey={(row) => row.supplyId}
      renderRow={(row) => <ConsumptionCells row={row} />}
    />
  );
}
