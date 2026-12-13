import { FileUp, PackagePlus, Receipt } from 'lucide-react';
import { useState } from 'react';
import type { InvoiceStockCandidate } from '../api/invoice-types';
import { formatMoney } from '../api/money';
import { formatQuantity } from '../api/quantity';
import { OptionalDateField } from '../calendar/OptionalDateField';
import { formatDayMonth } from '../history/date-keys';
import { InvoiceDialog } from '../purchases/InvoiceDialog';
import { formatIssuedAt, invoiceItemsLabel } from '../purchases/invoice-format';
import { invoiceViewOfPreview } from '../purchases/invoice-view';
import type { OutsideMarks } from '../purchases/outside-items';
import { SavedInvoiceDialog } from '../purchases/SavedInvoiceDialog';
import {
  invoiceCardOf,
  type InvoiceCard,
  type InvoiceDraft,
} from './expense-invoice-draft';
import { InvoiceImportOptions } from './InvoiceImportOptions';
import { groupStockCandidates } from './invoice-stock-groups';
import type { InvoiceReaderState } from './use-invoice-reader';
import { FormError } from '../components/FormError';

export interface InvoiceStockChoiceState {
  checked: boolean;
  expiresOn: string;
}

export type InvoiceStockMap = Record<number, InvoiceStockChoiceState>;

interface ExpenseInvoiceSectionProps {
  reader: InvoiceReaderState;
  /** Itens marcados ou desmarcados como fora da lanchonete (o Valor acompanha). */
  onOutsideChange(marks: OutsideMarks): void;
  stockChoices?: InvoiceStockMap;
  onStockChange?: (
    position: number,
    patch: Partial<InvoiceStockChoiceState>,
  ) => void;
  isLive?: boolean;
  businessDate?: string;
  today?: string;
  /** Itens que podem entrar no estoque (`stockCandidatesOf`). */
  stockCandidates?: InvoiceStockCandidate[];
  /** Nota mantida sem estoque: a tecla "Lançar no estoque" busca os itens (2026-12-04). */
  keptStock?: KeptStockKey;
}

export interface KeptStockKey {
  loaded: boolean;
  loading: boolean;
  error: string | null;
  onLoad(): void;
}

function KeptStockEntry({
  keptStock,
  isEmpty,
}: {
  keptStock: KeptStockKey;
  isEmpty: boolean;
}) {
  return (
    <>
      {!keptStock.loaded && (
        <button
          type="button"
          className="button button-secondary"
          onClick={keptStock.onLoad}
          disabled={keptStock.loading}
          aria-busy={keptStock.loading}
        >
          <PackagePlus aria-hidden />
          Lançar no estoque
        </button>
      )}
      {keptStock.loaded && isEmpty && (
        <p className="hint">Nenhum item da nota controla estoque.</p>
      )}
      <FormError message={keptStock.error} />
    </>
  );
}

interface InvoiceStockListProps {
  candidates: InvoiceStockCandidate[];
  choices: InvoiceStockMap;
  isLive: boolean;
  businessDate: string;
  today: string;
  onChange(position: number, patch: Partial<InvoiceStockChoiceState>): void;
}

type StockGroup = ReturnType<typeof groupStockCandidates>[number];

function InvoiceStockGroupRow({
  group,
  choices,
  isLive,
  today,
  onChange,
}: InvoiceStockListProps & { group: StockGroup }) {
  const state = choices[group.positions[0]] ?? {
    checked: isLive,
    expiresOn: '',
  };
  // Uma marca e uma validade por insumo: valem para todas as linhas dele na nota.
  const changeGroup = (patch: Partial<InvoiceStockChoiceState>) =>
    group.positions.forEach((position) => onChange(position, patch));
  return (
    <div className="invoice-stock-row">
      <label className="expense-item-check">
        <input
          type="checkbox"
          checked={state.checked}
          onChange={(event) => changeGroup({ checked: event.target.checked })}
        />
        {`${group.supplyName} (${formatQuantity(group.quantity)} ${group.countUnit})`}
      </label>
      <OptionalDateField
        label={`Vence ${group.supplyName}`}
        hideLabel
        emptyText="Sem validade"
        value={state.expiresOn}
        today={today}
        onChange={(date) => changeGroup({ expiresOn: date })}
      />
    </div>
  );
}

function InvoiceStockCandidates(props: InvoiceStockListProps) {
  return (
    <fieldset className="invoice-stock-list">
      <legend>Vai entrar no estoque</legend>
      {!props.isLive && (
        <p className="hint">
          {`Gasto de ${formatDayMonth(props.businessDate)}: a mercadoria já está no estoque? Marque para somar agora.`}
        </p>
      )}
      {groupStockCandidates(props.candidates).map((group) => (
        <InvoiceStockGroupRow key={group.supplyId} {...props} group={group} />
      ))}
    </fieldset>
  );
}

/** Sem nota: a tecla "Importar nota fiscal" ou, já aberta, as opções de importar. */
function InvoiceImportEntry({ reader }: { reader: InvoiceReaderState }) {
  if (reader.importing) return <InvoiceImportOptions reader={reader} />;
  return (
    <button
      type="button"
      className="button button-secondary invoice-import-key"
      onClick={reader.openImport}
    >
      <FileUp aria-hidden />
      Importar nota fiscal
    </button>
  );
}

/** O estoque da nota: a busca do estoque guardado e a lista do que vai entrar. */
function InvoiceStockArea(props: ExpenseInvoiceSectionProps) {
  const { keptStock, onStockChange } = props;
  const candidates = props.stockCandidates ?? [];
  const list = {
    candidates,
    choices: props.stockChoices ?? {},
    isLive: props.isLive ?? true,
    businessDate: props.businessDate ?? '',
    today: props.today ?? '',
  };
  return (
    <>
      {keptStock && (
        <KeptStockEntry
          keptStock={keptStock}
          isEmpty={candidates.length === 0}
        />
      )}
      {candidates.length > 0 && onStockChange && (
        <InvoiceStockCandidates {...list} onChange={onStockChange} />
      )}
    </>
  );
}

/**
 * Topo do formulário de gasto: a tecla "Importar nota fiscal" abre as opções (2026-10-30: o
 * campo fixo ocupava o formulário em todo gasto, e a maioria não tem nota). Com a nota lida ou
 * a do gasto em edição, fica o canhoto e, havendo candidatos, a lista "Vai entrar no estoque".
 */
export function ExpenseInvoiceSection(props: ExpenseInvoiceSectionProps) {
  const { reader } = props;
  const card = invoiceCardOf(reader.draft);
  const keptEntered =
    reader.draft.kind === 'kept' && reader.draft.summary.stockEnteredAt;
  return (
    <div className="invoice-reader">
      {!card && <InvoiceImportEntry reader={reader} />}
      <FormError message={reader.error} />
      {card && (
        <InvoiceStub
          card={card}
          draft={reader.draft}
          onRemove={reader.remove}
          onOutsideChange={props.onOutsideChange}
        />
      )}
      {keptEntered && (
        <p className="hint">Itens da nota já lançados no estoque.</p>
      )}
      <InvoiceStockArea {...props} />
    </div>
  );
}

function stubDetails(card: InvoiceCard): string {
  const items = invoiceItemsLabel(card.itemCount, card.outsideCount);
  const issued = formatIssuedAt(card.issuedAt);
  return card.number === null
    ? `${issued}, ${items}`
    : `Nota ${card.number}, ${issued}, ${items}`;
}

interface InvoiceStubProps {
  card: InvoiceCard;
  draft: InvoiceDraft;
  onRemove(): void;
  onOutsideChange(marks: OutsideMarks): void;
}

/** Canhoto da nota no formulário: mercado, emissão, itens e o "a pagar". */
function InvoiceStub({
  card,
  draft,
  onRemove,
  onOutsideChange,
}: InvoiceStubProps) {
  const [viewing, setViewing] = useState(false);
  return (
    <div className="invoice-stub" role="group" aria-label="Nota fiscal lida">
      <Receipt aria-hidden className="invoice-stub-icon" />
      <p className="invoice-stub-main">
        <strong>{card.vendorName}</strong>
        <span>{stubDetails(card)}</span>
      </p>
      <strong className="invoice-stub-due">
        {formatMoney(card.amountDue)}
      </strong>
      <div className="invoice-stub-actions">
        <button
          type="button"
          className="button button-secondary button-sm"
          onClick={() => setViewing(true)}
        >
          Ver itens
        </button>
        <button
          type="button"
          className="button-ghost button-sm button-danger"
          onClick={onRemove}
        >
          Tirar nota
        </button>
      </div>
      {viewing && (
        <DraftInvoiceDialog
          draft={draft}
          onOutsideChange={onOutsideChange}
          onClose={() => setViewing(false)}
        />
      )}
    </div>
  );
}

interface DraftInvoiceDialogProps {
  draft: InvoiceDraft;
  onOutsideChange(marks: OutsideMarks): void;
  onClose(): void;
}

/**
 * A nota lida agora vem da prévia; a do gasto em edição, do servidor. As duas abrem para marcar
 * o que é de fora (2026-10-25); na do servidor, até mexer, valem as marcas gravadas.
 */
function DraftInvoiceDialog({
  draft,
  onOutsideChange,
  onClose,
}: DraftInvoiceDialogProps) {
  if (draft.kind === 'kept')
    return (
      <SavedInvoiceDialog
        invoiceId={draft.summary.id}
        marking={{
          positions: draft.outside?.positions ?? null,
          businessDiscount: draft.outside?.businessDiscount ?? null,
          onChange: onOutsideChange,
        }}
        onClose={onClose}
      />
    );
  if (draft.kind !== 'read') return null;
  return (
    <InvoiceDialog
      invoice={invoiceViewOfPreview(draft.preview)}
      error={null}
      marking={{
        positions: draft.outside.positions,
        businessDiscount: draft.outside.businessDiscount,
        onChange: onOutsideChange,
      }}
      onClose={onClose}
    />
  );
}
