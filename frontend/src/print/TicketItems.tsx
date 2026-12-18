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

/** O que uma linha com valor precisa: a quantidade decide se o unitário aparece. */
type PricedLine = Pick<TicketItem, 'quantity' | 'unitPrice' | 'total'>;

/**
 * Quantas colunas o texto ocupa: as três sem preços; duas com quantidade 1, que mostra só o total
 * (o unitário é igual, 2026-12-17: o nome do lanche ganha largura e não quebra).
 */
function labelSpan(line: PricedLine, prices: boolean): number {
  if (!prices) return 3;
  return line.quantity === 1 ? 2 : 1;
}

/** O total na coluna da direita e, com 2 ou mais, o unitário antes dele; sem preços, nada. */
function PriceCells({ line, prices }: { line: PricedLine; prices: boolean }) {
  if (!prices) return null;
  return (
    <>
      {line.quantity !== 1 && (
        <td className="num">{formatAmount(line.unitPrice)}</td>
      )}
      <td className="num">{formatAmount(line.total)}</td>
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
          <td colSpan={labelSpan(addon, prices)}>{addon.label}</td>
          <PriceCells line={addon} prices={prices} />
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
 * O título mais longo que cabe ao lado do unitário e do total, medido em 2026-12-17 no cardápio
 * da produção na POS-80 (Arial 13px em negrito, 62 mm de texto): até 21 caracteres numa linha
 * ("2 X Calafrango Salada"); de 23 para cima o nome quebrava ("2 X Frango Bacon Salada").
 */
const TITLE_CHARS_BESIDE_PRICES = 21;

/**
 * Com 2 ou mais e o título comprido (2026-12-17): o nome na largura toda e o unitário e o total
 * na linha de baixo. Sempre embaixo deixava um vão feio no nome curto ("2 X Salada"), e sempre
 * ao lado quebrava o nome comprido ("X Calafrango Bacon Salada"). Com 1 só o total vai ao lado,
 * e o nome que ainda quebra se resolve com abreviação em Cadastros > Comanda.
 */
function pricesBelowName(item: TicketItem, prices: boolean): boolean {
  const title = item.newMark ? `${item.title} ${item.newMark}` : item.title;
  return (
    prices && item.quantity > 1 && title.length > TITLE_CHARS_BESIDE_PRICES
  );
}

/**
 * Uma linha por item, com os valores à direita, e os detalhes embaixo. O lanche saía em duas
 * linhas (2026-10-11, 58 mm); em 2026-12-17 (72 mm) passou a sair como no pop-up do pedido, e o
 * título comprido de 2 ou mais leva os valores para baixo do nome (`pricesBelowName`).
 * `ticket-lanche`: o nome em negrito (2026-11-10, a térmica às vezes falhava nessa linha).
 */
function ItemRows({ item, prices }: ItemRowsProps) {
  const below = pricesBelowName(item, prices);
  return (
    <tbody className={item.layout === 'lanche' ? 'ticket-lanche' : undefined}>
      <tr className="ticket-item-title">
        <td colSpan={below ? 3 : labelSpan(item, prices)}>
          <ItemTitle item={item} />
        </td>
        {!below && <PriceCells line={item} prices={prices} />}
      </tr>
      {below && (
        <tr className="ticket-item-price">
          <td>{formatAmount(item.unitPrice)}</td>
          <td />
          <td className="num">{formatAmount(item.total)}</td>
        </tr>
      )}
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
