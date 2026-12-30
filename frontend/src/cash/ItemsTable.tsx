import { formatAmount } from '../api/money';
import type { SaleBundleItem, SaleMenuItem } from '../api/types';
import { useTicketSettings } from '../print/ticket-settings';
import {
  comboContentLabel,
  comboPartsOf,
  type ComboParts,
} from './combo-contents';
import { nameWithMark, type ItemTreeRow } from './item-tree';

/** Os itens do combo aberto (2026-12-10), sem preço: o valor é o do combo, na linha dele. */
function ComboRows({ items }: { items: SaleBundleItem[] }) {
  return items.map((item, index) => (
    <tr key={`combo-${index}`} className="items-table-detail">
      <td />
      <td colSpan={3}>{comboContentLabel(item)}</td>
    </tr>
  ));
}

/** A observação ou o desconto do item, na largura toda; vazio não aparece. */
function NoteRow({ text }: { text?: string }) {
  if (!text) return null;
  return (
    <tr className="items-table-detail items-table-note">
      <td />
      <td colSpan={3}>{text}</td>
    </tr>
  );
}

interface ItemRowsProps {
  row: ItemTreeRow;
  mark: string;
  combo: ComboParts;
}

/** O pão, cada adicional com o preço dele e as retiradas: no combo, são do lanche dele. */
function LancheDetails({ row }: { row: ItemTreeRow }) {
  return (
    <>
      {row.choice && (
        <tr className="items-table-detail items-table-choice">
          <td />
          <td colSpan={3}>{row.choice.name}</td>
        </tr>
      )}
      {row.addons.map((addon) => (
        <tr key={addon.key} className="items-table-detail">
          <td />
          <td>{addon.label}</td>
          <td className="num">{formatAmount(addon.unitPrice)}</td>
          <td className="num">{formatAmount(addon.total)}</td>
        </tr>
      ))}
      {row.removals.map((removal) => (
        <tr key={removal} className="items-table-detail items-table-note">
          <td />
          <td colSpan={3}>{removal}</td>
        </tr>
      ))}
    </>
  );
}

/**
 * Linha do item e, embaixo, o lanche do combo, o pão, cada adicional com o preço dele, as
 * retiradas, o resto do combo (a bebida) e a observação.
 */
function ItemRows({ row, mark, combo }: ItemRowsProps) {
  return (
    <>
      <tr className="items-table-item">
        <td data-label="Qtd">{row.quantity}×</td>
        <td data-label="Item">{nameWithMark(row, mark)}</td>
        <td className="num" data-label="Unit.">
          {formatAmount(row.unitPrice)}
        </td>
        <td className="num" data-label="Total">
          {formatAmount(row.total)}
        </td>
      </tr>
      <ComboRows items={combo.main} />
      <LancheDetails row={row} />
      <ComboRows items={combo.rest} />
      <NoteRow text={row.note} />
      <NoteRow text={row.discountNote} />
    </>
  );
}

interface ItemsTableProps {
  rows: ItemTreeRow[];
  /** Cardápio do dia do caixa: os itens de cada combo, para o pop-up abrir o combo. */
  menu: SaleMenuItem[];
}

/**
 * Itens do pedido em colunas (pedido do usuário, 2026-10-10): Qtd, Item, Unit. e Total, no
 * pop-up do pedido. A comanda impressa tem o desenho dela (`print/TicketItems`, 2026-10-11).
 *
 * @example <ItemsTable rows={treeOfOrderItems(order.items)} menu={day.menu} />
 */
export function ItemsTable({ rows, menu }: ItemsTableProps) {
  const { artisanalMark } = useTicketSettings();
  return (
    <table className="items-table">
      <thead>
        <tr>
          <th>Qtd</th>
          <th>Item</th>
          <th className="num">Unit.</th>
          <th className="num">Total</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <ItemRows
            key={row.key}
            row={row}
            mark={artisanalMark}
            combo={comboPartsOf(menu, row.productId)}
          />
        ))}
      </tbody>
    </table>
  );
}
