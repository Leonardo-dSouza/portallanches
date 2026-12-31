import { ExternalLink } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { InvoiceView } from '../api/invoice-types';
import { centsToMoney, formatMoney, moneyToCents } from '../api/money';
import { Dialog } from '../components/Dialog';
import {
  documentNumberLabel,
  formatCnpj,
  formatDocumentDate,
  sefazInvoiceUrl,
} from './invoice-format';
import { InvoiceItemsTable } from './InvoiceItemsTable';
import type { InvoiceItemGroup } from './invoice-item-groups';
import {
  businessAmountOf,
  itemsWithDiscounts,
  outsideMarksOf,
  savedOutsidePositions,
  type OutsideMarks,
} from './outside-items';
import {
  useItemDiscounts,
  type ItemDiscountsState,
} from './use-item-discounts';
import { useOutsideToggle, type OutsideMarking } from './use-outside-toggle';

interface InvoiceDialogProps {
  /** null enquanto a nota carrega. */
  invoice: InvoiceView | null;
  error: string | null;
  /** Código do produto cuja linha fica destacada (vindo do Histórico do produto). */
  highlightCode?: string;
  /** Com ela, cada item ganha a caixinha "Fora"; sem ela, a nota é só para ler. */
  marking?: OutsideMarking;
  /** Teclas a mais no rodapé, antes do "Fechar" (o "Salvar marcação" de Compras). */
  actions?: ReactNode;
  /** Ação de ligar ou editar a ligação do item a um insumo do estoque. */
  onLink?(group: InvoiceItemGroup): void;
  onClose(): void;
}

/** SEFAZ (com a nota carregada; o cupom não está lá), as teclas a mais e o "Fechar", travado enquanto há aviso. */
function InvoiceDialogActions({
  invoice,
  actions,
  closeBlocked,
  onClose,
}: Pick<InvoiceDialogProps, 'invoice' | 'actions' | 'onClose'> & {
  closeBlocked: boolean;
}) {
  return (
    <div className="dialog-actions">
      {invoice?.accessKey && (
        <a
          className="button button-secondary"
          href={sefazInvoiceUrl(invoice.accessKey)}
          target="_blank"
          rel="noreferrer"
        >
          <ExternalLink aria-hidden />
          Abrir na SEFAZ
        </a>
      )}
      {actions}
      <button
        type="button"
        className="button"
        onClick={onClose}
        disabled={closeBlocked}
      >
        Fechar
      </button>
    </div>
  );
}

/**
 * A nota fiscal como no cupom: mercado, emissão, itens em colunas e os totais. Usada no Caixa
 * (antes e depois de salvar o gasto), na Análise do dia e em Compras. Os itens fora da
 * lanchonete (2026-10-25) aparecem marcados e saem do total da lanchonete.
 *
 * @example <InvoiceDialog invoice={invoiceViewOfPreview(preview)} error={null} onClose={close} />
 */
export function InvoiceDialog({
  invoice,
  error,
  highlightCode,
  marking,
  actions,
  onLink,
  onClose,
}: InvoiceDialogProps) {
  const [problem, setProblem] = useState<string | null>(null);
  const effectiveMarking = marking && {
    ...marking,
    onProblemChange(msg: string | null) {
      setProblem(msg);
      marking.onProblemChange?.(msg);
    },
  };
  return (
    <Dialog title={invoice?.vendorName ?? 'Nota fiscal'} onClose={onClose} wide>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {!invoice && !error && <p className="page-message">Carregando a nota…</p>}
      {invoice && (
        <InvoiceSheet
          invoice={invoice}
          highlightCode={highlightCode}
          marking={effectiveMarking}
          onLink={onLink}
        />
      )}
      <InvoiceDialogActions
        invoice={invoice}
        actions={actions}
        closeBlocked={Boolean(problem)}
        onClose={onClose}
      />
    </Dialog>
  );
}

interface InvoiceSheetProps {
  invoice: InvoiceView;
  highlightCode?: string;
  marking?: OutsideMarking;
  onLink?(group: InvoiceItemGroup): void;
}

function MarkingHint() {
  return (
    <p className="hint">
      Marque o que não é da lanchonete (compra de casa): sai do valor do gasto.
    </p>
  );
}

function InvoiceSheet({
  invoice,
  highlightCode,
  marking,
  onLink,
}: InvoiceSheetProps) {
  const { items } = invoice;
  const positions = marking?.positions ?? savedOutsidePositions(items);
  const discounts = useItemDiscounts(invoice, marking);
  const toggle = useOutsideToggle(
    items,
    positions,
    marking,
    invoice,
    discounts.itemDiscounts,
  );
  const outside = outsideMarksOf({
    ...invoice,
    positions,
    businessDiscount: discounts.businessDiscount,
  });
  // Nota sem desconto não tem o que repartir: sem campo (2026-12-19).
  const typing = Boolean(marking) && moneyToCents(invoice.discount) > 0;
  return (
    <>
      <InvoiceFacts invoice={invoice} />
      {marking && <MarkingHint />}
      <InvoiceItemsTable
        items={itemsWithDiscounts(items, discounts.itemDiscounts)}
        outside={new Set(positions)}
        highlightCode={highlightCode}
        onToggle={toggle.onToggle}
        onLink={onLink}
        discountField={typing ? discounts : undefined}
      />
      {toggle.problem && (
        <p className="form-error" role="alert">
          {toggle.problem}
        </p>
      )}
      <InvoiceTotals invoice={invoice} outside={outside} />
      {typing && <DiscountNotices discounts={discounts} />}
      <LaunchedNotice invoice={invoice} outside={outside} />
    </>
  );
}

/**
 * Abaixo dos totais (2026-12-19): a soma acima do desconto da nota (trava) ou quanto falta digitar
 * para fechar o desconto (só aviso; o que ninguém digitou fica com os itens de fora ou a lanchonete).
 */
function DiscountNotices({ discounts }: { discounts: ItemDiscountsState }) {
  if (discounts.sumProblem)
    return (
      <p className="form-error" role="alert">
        {discounts.sumProblem}
      </p>
    );
  if (discounts.missingCents === 0) return null;
  const missing = formatMoney(centsToMoney(discounts.missingCents));
  return (
    <p className="invoice-missing-discount">
      {`Faltam ${missing} para fechar o desconto da nota`}
    </p>
  );
}

/**
 * Cabeçalho numa linha (2026-12-02: a grade de 4 campos ocupava meia janela antes dos itens);
 * o mercado já é o título da janela.
 */
function InvoiceFacts({ invoice }: { invoice: InvoiceView }) {
  const number = documentNumberLabel(invoice.number);
  const facts = [
    invoice.series === null ? number : `${number}, série ${invoice.series}`,
    formatDocumentDate(invoice),
    invoice.paymentLabel ?? 'Pagamento não informado',
  ];
  return (
    <div className="invoice-facts">
      <p className="invoice-facts-line">{facts.join(' · ')}</p>
      <p className="invoice-facts-issuer">
        {`${invoice.legalName} · CNPJ ${formatCnpj(invoice.issuerCnpj)}`}
      </p>
    </div>
  );
}

interface InvoiceTotalsProps {
  invoice: InvoiceView;
  outside: OutsideMarks;
}

function InvoiceTotals({ invoice, outside }: InvoiceTotalsProps) {
  return (
    <dl className="invoice-totals">
      <div>
        <dt>{`Total dos itens (${invoice.items.length})`}</dt>
        <dd>{formatMoney(invoice.itemsTotal)}</dd>
      </div>
      {invoice.discount !== '0.00' && (
        <div>
          <dt>Desconto</dt>
          <dd>{`− ${formatMoney(invoice.discount)}`}</dd>
        </div>
      )}
      <div className="invoice-due">
        <dt>A pagar</dt>
        <dd>{formatMoney(invoice.amountDue)}</dd>
      </div>
      {outside.positions.length > 0 && (
        <OutsideTotals amountDue={invoice.amountDue} outside={outside} />
      )}
    </dl>
  );
}

/** Quanto saiu da nota (itens de fora) e o que ficou para a lanchonete. */
function OutsideTotals({
  amountDue,
  outside,
}: {
  amountDue: string;
  outside: OutsideMarks;
}) {
  return (
    <>
      <div className="invoice-outside-total">
        <dt>{`Fora da lanchonete (${outside.positions.length})`}</dt>
        <dd>{`− ${formatMoney(centsToMoney(outside.cents))}`}</dd>
      </div>
      <div className="invoice-business-total">
        <dt>Da lanchonete</dt>
        <dd>{formatMoney(businessAmountOf(amountDue, outside.cents))}</dd>
      </div>
    </>
  );
}

/** O gasto lançado, quando difere do que a nota dá para a lanchonete. */
function LaunchedNotice({ invoice, outside }: InvoiceTotalsProps) {
  const launched = invoice.expenseAmount;
  const expected = businessAmountOf(invoice.amountDue, outside.cents);
  if (launched === null || launched === expected) return null;
  return (
    <p className="form-notice">{`Gasto lançado: ${formatMoney(launched)}`}</p>
  );
}
