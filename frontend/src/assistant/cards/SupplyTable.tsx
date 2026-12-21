import type {
  PaidLine,
  SupplyConsumptionRow,
  SupplyPriceRow,
} from '../../api/assistant-card-types';
import { noteDate, perUnit, periodSubtitle, withUnit } from './card-format';
import type { CardOf } from './card-props';
import { CardTable } from './CardTable';

const PRICE_COLUMNS = [
  { label: 'Insumo' },
  { label: 'Último', numeric: true },
  { label: 'Mais barato', numeric: true },
  { label: 'Média', numeric: true },
];

/** Só nos cartões que trazem o menor preço pago (da Etapa 1.6 em diante). */
const LOWEST_COLUMN = { label: 'Menor pago', numeric: true };

const CONSUMPTION_COLUMNS = [
  { label: 'Insumo' },
  { label: 'Consumo', numeric: true },
  { label: 'Noites abertas', numeric: true },
];

const paidText = (line: PaidLine, unit: string): string =>
  `${perUnit(line.paidPerUnit, unit)} em ${noteDate(line.issuedAt)}`;

/**
 * O produto como a SEFAZ escreveu fica fora: o nome é o do cadastro. O mercado aparece só no menor pago, que
 * responde "onde foi mais barato".
 */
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
      {row.lowest && (
        <td className="num">
          {paidText(row.lowest, unit)}
          <span className="card-subtitle">
            {row.lowest.textoDeTerceiro.fornecedor}
          </span>
        </td>
      )}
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
 * Preços pagos por insumo no período: último, mais barato (com a data) e a média por unidade.
 *
 * @example <SupplyPriceTable card={card} />
 */
export function SupplyPriceTable({ card }: { card: CardOf<'supply_prices'> }) {
  const hasLowest = card.rows.some((row) => row.lowest);
  return (
    <CardTable
      title="Preços pagos"
      subtitle={periodSubtitle(card.period)}
      columns={hasLowest ? [...PRICE_COLUMNS, LOWEST_COLUMN] : PRICE_COLUMNS}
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
