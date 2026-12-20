import { ChevronDown, ChevronRight, History } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { formatMoney } from '../api/money';
import type { BoardOffer, SupplyPriceBoardRow } from '../api/purchase-types';
import type { DateRange } from '../api/types';
import { EmptyState } from '../components/EmptyState';
import { SearchField } from '../components/SearchField';
import { formatUnitPrice } from '../costs/base-price-values';
import { DiscountedPrice } from './DiscountedPrice';
import { useRangeData } from '../history/use-range-data';
import { formatIssuedAt } from './invoice-format';
import { matchesSearch } from './price-change';
import { PeriodContent } from './PeriodContent';
import { SupplyPriceHistoryDialog } from './SupplyPriceHistory';
import { usePurchaseApi } from './use-purchase-api';

/** "R$ 36,90/kg": pago por unidade do insumo (2 casas a partir de R$ 0,10, 4 abaixo). */
/** Pago por unidade do insumo; com desconto do item, o cheio riscado antes (2026-12-19). */
function PerUnit(props: {
  price: { paidPerUnit: string; grossPerUnit: string | null };
  countUnit: string;
}) {
  return (
    <>
      <DiscountedPrice
        paid={props.price.paidPerUnit}
        gross={props.price.grossPerUnit}
        format={formatUnitPrice}
      />
      {`/${props.countUnit}`}
    </>
  );
}

const dayOf = (iso: string) => formatIssuedAt(iso).slice(0, 10);

const purchasesText = (count: number) =>
  count === 1 ? '1 compra' : `${count} compras`;

function BoardFigure(props: {
  label: string;
  value: ReactNode;
  detail: string;
}) {
  return (
    <span className="board-figure">
      <span className="board-label">{props.label}</span>
      <strong>{props.value}</strong>
      {/* Texto longo corta com "…": o title mostra inteiro ao passar o mouse. */}
      <span title={props.detail}>{props.detail}</span>
    </span>
  );
}

function BoardRowButton(props: {
  row: SupplyPriceBoardRow;
  open: boolean;
  onToggle(): void;
}) {
  const { row, open } = props;
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <button
      type="button"
      className="board-row"
      aria-expanded={open}
      onClick={props.onToggle}
    >
      <span className="board-name">{row.supplyName}</span>
      <BoardFigure
        label="pagou por último"
        value={<PerUnit price={row.last} countUnit={row.countUnit} />}
        detail={`${row.last.vendorName}, ${dayOf(row.last.issuedAt)}`}
      />
      <BoardFigure
        label="mais barato"
        value={<PerUnit price={row.cheapest} countUnit={row.countUnit} />}
        // Com a data: o mais barato pode ser de meses atrás (Bacon Rezende de agosto, 2026-12-02).
        detail={`${row.cheapest.productName} no ${row.cheapest.vendorName}, ${dayOf(row.cheapest.issuedAt)}`}
      />
      <BoardFigure
        label="gasto no período"
        value={formatMoney(row.spent)}
        detail={purchasesText(row.purchaseCount)}
      />
      <Chevron className="board-chevron" aria-hidden />
    </button>
  );
}

/** Preço de mais de 90 dias antes da última compra do insumo: serve de referência, não de cotação. */
const STALE_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

function isStale(offer: BoardOffer, lastIssuedAt: string): boolean {
  const gap = Date.parse(lastIssuedAt) - Date.parse(offer.issuedAt);
  return gap > STALE_DAYS * DAY_MS;
}

function OfferRow(props: {
  offer: BoardOffer;
  countUnit: string;
  stale: boolean;
  /** Mais de uma oferta: só aí o "mais barato" diz alguma coisa. */
  compared: boolean;
}) {
  const { offer, stale } = props;
  return (
    <tr data-stale={stale}>
      <td>{dayOf(offer.issuedAt)}</td>
      <td>{offer.productName}</td>
      <td>{offer.vendorName}</td>
      <td className="num">
        <strong>
          <PerUnit price={offer} countUnit={props.countUnit} />
        </strong>
      </td>
      <td className="num">{purchasesText(offer.purchaseCount)}</td>
      <td>
        {props.compared && offer.cheapest && (
          <span className="tag tag-success">mais barato</span>
        )}
        {stale && <span className="tag tag-muted">preço antigo</span>}
      </td>
    </tr>
  );
}

/**
 * O último preço de cada marca em cada mercado, da compra mais recente para a mais antiga
 * (2026-12-02: por marca e do mais barato primeiro, o preço de agosto vinha antes do de ontem).
 */
function OffersTable({ row }: { row: SupplyPriceBoardRow }) {
  return (
    <div className="table-scroll board-offers">
      <table className="table table-cards">
        <thead>
          <tr>
            <th>Última compra</th>
            <th>Marca</th>
            <th>Mercado</th>
            <th className="num">{`Por ${row.countUnit}`}</th>
            <th className="num">Compras</th>
            <th>
              <span className="sr-only">Situação</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {row.offers.map((offer) => (
            <OfferRow
              key={`${offer.productName}|${offer.vendorName}|${offer.issuedAt}`}
              offer={offer}
              countUnit={row.countUnit}
              stale={isStale(offer, row.last.issuedAt)}
              compared={row.offers.length > 1}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function BoardDetail(props: { row: SupplyPriceBoardRow; onHistory(): void }) {
  const { row } = props;
  return (
    <div className="board-detail">
      <OffersTable row={row} />
      <button
        type="button"
        className="button button-secondary button-sm"
        aria-label={`Ver o histórico do ${row.supplyName}`}
        onClick={props.onHistory}
      >
        <History aria-hidden />
        Ver o histórico
      </button>
    </div>
  );
}

type BoardOrder = 'name' | 'recent';

/** Ordem da lista: por nome (padrão) ou o comprado por último primeiro. */
function sortBoard(
  rows: SupplyPriceBoardRow[],
  order: BoardOrder,
): SupplyPriceBoardRow[] {
  if (order === 'name') return rows;
  return [...rows].sort((a, b) =>
    b.last.issuedAt.localeCompare(a.last.issuedAt),
  );
}

function OrderChips(props: {
  order: BoardOrder;
  onChange(o: BoardOrder): void;
}) {
  const chip = (value: BoardOrder, label: string) => (
    <button
      type="button"
      className={`toggle-key toggle-key-sm ${props.order === value ? 'toggle-key-brand' : ''}`}
      aria-pressed={props.order === value}
      onClick={() => props.onChange(value)}
    >
      {label}
    </button>
  );
  return (
    <div className="board-order" role="group" aria-label="Ordem">
      {chip('name', 'Nome')}
      {chip('recent', 'Comprado por último')}
    </div>
  );
}

function BoardList({ rows }: { rows: SupplyPriceBoardRow[] }) {
  const [query, setQuery] = useState('');
  const [order, setOrder] = useState<BoardOrder>('name');
  const [openId, setOpenId] = useState<number | null>(null);
  const [history, setHistory] = useState<SupplyPriceBoardRow | null>(null);
  const shown = sortBoard(
    rows.filter((row) => matchesSearch(query, row.supplyName)),
    order,
  );
  const toggle = (id: number) =>
    setOpenId((current) => (current === id ? null : id));
  return (
    <>
      <div className="purchases-toolbar">
        <SearchField
          label="Buscar insumo"
          placeholder="Nome do insumo"
          value={query}
          onChange={setQuery}
        />
        <OrderChips order={order} onChange={setOrder} />
        <p className="hint">
          Preços por unidade do insumo. Abra o insumo para ver o último preço de
          cada marca em cada mercado, do mais recente ao mais antigo.
        </p>
      </div>
      <ul className="card card-flush board-list">
        {shown.map((row) => (
          <li key={row.supplyId}>
            <BoardRowButton
              row={row}
              open={openId === row.supplyId}
              onToggle={() => toggle(row.supplyId)}
            />
            {openId === row.supplyId && (
              <BoardDetail row={row} onHistory={() => setHistory(row)} />
            )}
          </li>
        ))}
      </ul>
      {history && (
        <SupplyPriceHistoryDialog
          supply={{ id: history.supplyId, name: history.supplyName }}
          onClose={() => setHistory(null)}
        />
      )}
    </>
  );
}

/**
 * Compras → Preços → Por insumo (2026-11-18): quanto pagou, onde foi mais barato e o último preço de
 * cada marca em cada mercado, do mais recente ao mais antigo; o histórico do insumo abre daqui.
 *
 * @example <SupplyPriceBoard range={range} />
 */
export function SupplyPriceBoard({ range }: { range: DateRange | null }) {
  const purchases = usePurchaseApi();
  const state = useRangeData(purchases.priceBoard, range);
  return (
    <PeriodContent
      state={state}
      loadingLabel="Carregando os preços por insumo…"
    >
      {(rows) =>
        rows.length === 0 ? (
          <EmptyState
            title="Nenhum insumo com compra ligada"
            hint="Ligue os itens das notas em Compras → Notas para ver os preços por insumo."
          />
        ) : (
          <BoardList rows={rows} />
        )
      }
    </PeriodContent>
  );
}
