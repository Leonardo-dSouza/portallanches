import { Check } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ExpenseInvoiceDetail } from '../api/invoice-types';
import { formatMoney } from '../api/money';
import type { PurchaseInvoiceRow } from '../api/purchase-types';
import { InvoiceDialog } from './InvoiceDialog';
import { formatStockEnteredBadge } from './invoice-format';
import type { InvoiceItemGroup } from './invoice-item-groups';
import { LinkSupplyDialog } from './LinkSupplyDialog';
import { useOutsideSave, type OutsideSaveState } from './use-outside-save';
import { useSavedInvoice } from './use-saved-invoice';

interface EditableInvoiceDialogProps {
  invoiceId: number;
  purchaseInvoice?: PurchaseInvoiceRow;
  /** Código do produto a destacar (a nota aberta pelo Histórico do produto). */
  highlightCode?: string;
  /** Marcas gravadas: a lista atrás (Notas, Preços) recarrega. */
  onSaved(): void;
  onClose(): void;
}

function mergeInvoiceAlerts(
  invoice: ExpenseInvoiceDetail | null,
  purchaseInvoice?: PurchaseInvoiceRow,
): ExpenseInvoiceDetail | null {
  if (!invoice || !purchaseInvoice?.items) return invoice;
  const itemsByPosition = new Map(
    purchaseInvoice.items.map((it) => [it.position, it]),
  );
  return {
    ...invoice,
    items: invoice.items.map((item) => {
      const matched = itemsByPosition.get(item.position);
      if (!matched) return item;
      return {
        ...item,
        link: matched.link,
        alert: matched.alert,
      };
    }),
  };
}

/** "Entrou no estoque em …" quando a nota já deu entrada nos insumos. */
function stockBadgeOf(purchaseInvoice?: PurchaseInvoiceRow): string | null {
  if (!purchaseInvoice?.stockEnteredAt) return null;
  return formatStockEnteredBadge(
    purchaseInvoice.stockEnteredAt,
    purchaseInvoice.stockEnteredByName,
  );
}

/** A nota gravada com os avisos de preço da lista e as marcas de fora; gravar relê os dois. */
function useEditableInvoice(
  invoiceId: number,
  purchaseInvoice: PurchaseInvoiceRow | undefined,
  onSaved: () => void,
) {
  const saved = useSavedInvoice(invoiceId);
  const refresh = () => {
    saved.reload();
    onSaved();
  };
  const { discount, businessDiscount } = saved.invoice ?? {};
  const outside = useOutsideSave(
    invoiceId,
    refresh,
    discount,
    businessDiscount,
  );
  const invoice = useMemo(
    () => mergeInvoiceAlerts(saved.invoice, purchaseInvoice),
    [saved.invoice, purchaseInvoice],
  );
  return { saved, outside, invoice, refresh };
}

function InvoiceExtraActions({
  purchaseInvoice,
  hasInvoice,
  outside,
}: {
  purchaseInvoice?: PurchaseInvoiceRow;
  hasInvoice: boolean;
  outside: OutsideSaveState;
}) {
  const stockBadge = stockBadgeOf(purchaseInvoice);
  return (
    <>
      {stockBadge && (
        <span className="tag tag-success font-medium" role="status">
          {stockBadge}
        </span>
      )}
      {hasInvoice && <SaveMarksAction outside={outside} />}
    </>
  );
}

/**
 * A nota em Compras (2026-10-25): o admin marca o que não é da lanchonete e salva; o gasto
 * daquela noite é recalculado no servidor, mesmo com a noite fechada.
 *
 * @example <EditableInvoiceDialog invoiceId={12} onSaved={list.reload} onClose={close} />
 */
export function EditableInvoiceDialog({
  invoiceId,
  purchaseInvoice,
  highlightCode,
  onSaved,
  onClose,
}: EditableInvoiceDialogProps) {
  const { saved, outside, invoice, refresh } = useEditableInvoice(
    invoiceId,
    purchaseInvoice,
    onSaved,
  );
  const [linkingItem, setLinkingItem] = useState<InvoiceItemGroup | null>(null);
  const vendorId = purchaseInvoice?.vendorId;
  return (
    <>
      <InvoiceDialog
        invoice={invoice}
        error={saved.error ?? outside.error}
        highlightCode={highlightCode}
        marking={outside.marking}
        actions={
          <InvoiceExtraActions
            purchaseInvoice={purchaseInvoice}
            hasInvoice={saved.invoice !== null}
            outside={outside}
          />
        }
        onLink={vendorId ? setLinkingItem : undefined}
        onClose={onClose}
      />
      {linkingItem !== null && vendorId && (
        <LinkSupplyDialog
          vendorId={vendorId}
          item={linkingItem}
          onSaved={refresh}
          onClose={() => setLinkingItem(null)}
        />
      )}
    </>
  );
}

/** "Salvar marcação" e, depois de salvar, o valor novo do gasto da noite. */
function SaveMarksAction({ outside }: { outside: OutsideSaveState }) {
  return (
    <>
      {outside.saved && (
        <span className="invoice-saved" role="status">
          {`Salvo: gasto da noite ${formatMoney(outside.saved.expenseAmount)}`}
        </span>
      )}
      <button
        type="button"
        className="button button-secondary"
        disabled={!outside.dirty || outside.saving || Boolean(outside.problem)}
        aria-busy={outside.saving}
        onClick={() => void outside.save()}
      >
        <Check aria-hidden />
        Salvar marcação
      </button>
    </>
  );
}
