import { formatAmount } from '../api/money';
import type { TicketItem } from './ticket-items';

interface ItemRowsProps {
  item: TicketItem;
  /** Falso no consumo interno (2026-10-23): o nome ocupa a largura toda, sem valores. */
  prices: boolean;
}

/** O nome no papel e, no ALTERADO, a marca do que é novo. */
function ItemTitle({ item }: { item: TicketItem }) {
  return (
    <>
      {item.title}
      {item.newMark && <strong className="ticket-new"> {item.newMark}</strong>}
    </>
  );
}

/** Unitário e total nas duas colunas da direita; sem preços, nada (o texto ocupa as três). */
function PriceCells({
  unit,
  total,
  prices,
}: {
  unit: string;
  total: string;
  prices: boolean;
}) {
  if (!prices) return null;
  return (
    <>
      <td className="num">{formatAmount(unit)}</td>
      <td className="num">{formatAmount(total)}</td>
    </>
  );
}

/** Uma parte do combo aberto, sem valor. */
function BundleRows({ lines }: { lines: string[] }) {
  return lines.map((line, index) => (
    <tr key={`bundle-${index}`} className="ticket-item-detail">
      <td colSpan={3}>{line}</td>
    </tr>
  ));
}

/**
 * O lanche do combo aberto (sem valor), o pão, os adicionais ("+1 LC", unit., total), as
 * retiradas, o resto do combo (a bebida, 2026-12-10) e a observação, embaixo do nome.
 */
function ItemDetails({ item, prices }: ItemRowsProps) {
  return (
    <>
      <BundleRows lines={item.bundle.main} />
      {item.choice && (
        <tr className="ticket-item-detail ticket-item-choice">
          <td colSpan={3}>{item.choice}</td>
        </tr>
      )}
      {item.addons.map((addon) => (
        <tr key={addon.key} className="ticket-item-detail ticket-item-addon">
          <td colSpan={prices ? 1 : 3}>{addon.label}</td>
          <PriceCells
            unit={addon.unitPrice}
            total={addon.total}
            prices={prices}
          />
        </tr>
      ))}
      {/* Numa linha só, separadas por vírgula (80 mm, 2026-12-17): uma por linha gastava bobina. */}
      {item.removals.length > 0 && (
        <tr className="ticket-item-detail">
          <td colSpan={3}>{item.removals.join(', ')}</td>
        </tr>
      )}
      <BundleRows lines={item.bundle.rest} />
      {item.note && (
        <tr className="ticket-item-detail ticket-item-note">
          <td colSpan={3}>{item.note}</td>
        </tr>
      )}
    </>
  );
}

/**
 * Uma linha por item, com o unitário e o total à direita, e os detalhes embaixo. O lanche saía
 * em duas linhas (2026-10-11, 58 mm); desde 2026-12-17 (72 mm) sai como o resto, como no
 * pop-up do pedido. `ticket-lanche`: o nome em negrito (2026-11-10, a térmica às vezes falhava
 * nessa linha).
 */
function ItemRows({ item, prices }: ItemRowsProps) {
  return (
    <tbody className={item.layout === 'lanche' ? 'ticket-lanche' : undefined}>
      <tr className="ticket-item-title">
        <td colSpan={prices ? 1 : 3}>
          <ItemTitle item={item} />
        </td>
        <PriceCells unit={item.unitPrice} total={item.total} prices={prices} />
      </tr>
      <ItemDetails item={item} prices={prices} />
    </tbody>
  );
}

/**
 * Itens da comanda impressa (pedido do usuário, 2026-10-11), sem o cabeçalho das colunas. Um
 * `tbody` por item, para a linha tracejada entre eles (2026-12-17; antes, só um respiro).
 *
 * @example <TicketItems items={receipt.items} prices />
 */
export function TicketItems({
  items,
  prices,
}: {
  items: TicketItem[];
  prices: boolean;
}) {
  return (
    <table className="ticket-items">
      {items.map((item) => (
        <ItemRows key={item.key} item={item} prices={prices} />
      ))}
    </table>
  );
}
