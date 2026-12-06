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
      {keptStock.error && (
        <p className="form-error" role="alert">
          {keptStock.error}
        </p>
      )}
    </>
  );
}

function InvoiceStockCandidates({
  candidates,
  choices,
  isLive,
  businessDate,
  today,
  onChange,
}: {
  candidates: InvoiceStockCandidate[];
  choices: InvoiceStockMap;
  isLive: boolean;
  businessDate: string;
  today: string;
  onChange(position: number, patch: Partial<InvoiceStockChoiceState>): void;
}) {
  return (
    <fieldset className="invoice-stock-list">
      <legend>Vai entrar no estoque</legend>
      {!isLive && (
        <p className="hint">
          {`Gasto de ${formatDayMonth(businessDate)}: a mercadoria já está no estoque? Marque para somar agora.`}
        </p>
      )}
      {groupStockCandidates(candidates).map((group) => {
        const first = group.positions[0];
        const state = choices[first] ?? { checked: isLive, expiresOn: '' };
        // Uma marca e uma validade por insumo: valem para todas as linhas dele na nota.
        const changeGroup = (patch: Partial<InvoiceStockChoiceState>) =>
          group.positions.forEach((position) => onChange(position, patch));
        return (
          <div key={group.supplyId} className="invoice-stock-row">
            <label className="expense-item-check">
              <input
                type="checkbox"
                checked={state.checked}
                onChange={(event) =>
                  changeGroup({ checked: event.target.checked })
                }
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
      })}
    </fieldset>
  );
}

/**
 * Topo do formulário de gasto: a tecla "Importar nota fiscal" abre as opções (2026-10-30: o
 * campo fixo ocupava o formulário em todo gasto, e a maioria não tem nota). Com a nota lida ou
 * a do gasto em edição, fica o canhoto e, havendo candidatos, a lista "Vai entrar no estoque".
 */
export function ExpenseInvoiceSection({
  reader,
  onOutsideChange,
  stockChoices = {},
  onStockChange,
  isLive = true,
  businessDate = '',
  today = '',
  stockCandidates: candidates = [],
  keptStock,
}: ExpenseInvoiceSectionProps) {
  const card = invoiceCardOf(reader.draft);
  return (
    <div className="invoice-reader">
      {!card && !reader.importing && (
        <button
          type="button"
          className="button button-secondary invoice-import-key"
          onClick={reader.openImport}
        >
          <FileUp aria-hidden />
          Importar nota fiscal
        </button>
      )}
      {!card && reader.importing && <InvoiceImportOptions reader={reader} />}
      {reader.error && (
        <p className="form-error" role="alert">
          {reader.error}
        </p>
      )}
      {card && (
        <InvoiceStub
          card={card}
          draft={reader.draft}
          onRemove={reader.remove}
          onOutsideChange={onOutsideChange}
        />
      )}
      {reader.draft.kind === 'kept' && reader.draft.summary.stockEnteredAt && (
        <p className="hint">Itens da nota já lançados no estoque.</p>
      )}
      {keptStock && (
        <KeptStockEntry
          keptStock={keptStock}
          isEmpty={candidates.length === 0}
        />
      )}
      {candidates.length > 0 && onStockChange && (
        <InvoiceStockCandidates
          candidates={candidates}
          choices={stockChoices}
          isLive={isLive}
          businessDate={businessDate}
          today={today}
          onChange={onStockChange}
        />
      )}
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
