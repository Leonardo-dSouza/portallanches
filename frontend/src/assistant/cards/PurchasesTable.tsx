import type {
  PurchaseEntry,
  SupplyPurchasesRow,
} from '../../api/assistant-card-types';
import { noteDate, perUnit, periodSubtitle, withUnit } from './card-format';
import type { CardOf } from './card-props';
import { CardTable } from './CardTable';

const COLUMNS = [
  { label: 'Compra' },
  { label: 'Mercado' },
  { label: 'Quantidade', numeric: true },
  { label: 'Preço', numeric: true },
];

function PurchaseCells({
  entry,
  unit,
}: {
  entry: PurchaseEntry;
  unit: string;
}) {
  return (
    <>
      <th scope="row">{noteDate(entry.issuedAt)}</th>
      <td title={entry.textoDeTerceiro.produto}>
        {entry.textoDeTerceiro.fornecedor}
      </td>
      <td className="num">{withUnit(entry.quantity, unit)}</td>
      <td className="num">{perUnit(entry.paidPerUnit, unit)}</td>
    </>
  );
}

const lowestText = ({ lowest, countUnit }: SupplyPurchasesRow): string =>
  `Menor preço pago: ${perUnit(lowest.paidPerUnit, countUnit)} em ${noteDate(lowest.issuedAt)} — ${lowest.textoDeTerceiro.fornecedor}`;

/**
 * "Quanto paguei nas últimas 2 compras": uma tabela por insumo, da compra mais nova à mais antiga, e o menor preço
 * já pago com o mercado. Duas linhas da mesma nota aparecem as duas.
 *
 * @example <PurchasesTable card={card} />
 */
export function PurchasesTable({ card }: { card: CardOf<'supply_purchases'> }) {
  return card.rows.map((row) => {
    const entries = row.purchases.map((entry, position) => ({
      ...entry,
      position,
    }));
    return (
      <div key={row.supplyId} className="w-full">
        <CardTable
          title={`Compras de ${row.supplyName}`}
          subtitle={periodSubtitle(card.period)}
          columns={COLUMNS}
          rows={entries}
          rowKey={(entry) => entry.position}
          renderRow={(entry) => (
            <PurchaseCells entry={entry} unit={row.countUnit} />
          )}
        />
        <p className="card-notes">{lowestText(row)}</p>
      </div>
    );
  });
}
