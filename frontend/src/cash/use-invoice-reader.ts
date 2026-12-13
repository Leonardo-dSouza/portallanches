import { useState } from 'react';
import type { InvoiceApi } from '../api/invoice-api';
import type { InvoicePreview } from '../api/invoice-types';
import type { Expense } from '../api/types';
import type { OutsideMarks } from '../purchases/outside-items';
import {
  initialInvoiceDraft,
  invoiceFileProblem,
  readInvoiceDraft,
  withOutsideMarks,
  withoutInvoice,
  type InvoiceDraft,
} from './expense-invoice-draft';
import { useSubmitState, type SubmitState } from './use-submit-state';

interface UseInvoiceReaderArgs {
  invoices: InvoiceApi;
  editing: Expense | null;
  /** Nota lida: o formulário se preenche com ela. */
  onRead(preview: InvoicePreview): void;
}

export interface InvoiceReaderState {
  code: string;
  setCode(code: string): void;
  draft: InvoiceDraft;
  error: string | null;
  reading: boolean;
  /** As opções de importar a nota estão abertas (ficam atrás da tecla, 2026-10-30). */
  importing: boolean;
  openImport(): void;
  /** Volta para a tecla, sem o que foi digitado. */
  closeImport(): void;
  read(): Promise<void>;
  /** Lê a nota do HTML salvo no navegador (sem consultar a SEFAZ). */
  importFile(file: File): Promise<void>;
  remove(): void;
  /** As marcas de fora novas na nota lida ou mantida (2026-10-25). */
  setOutside(marks: OutsideMarks): void;
  /** Depois de salvar: o próximo gasto começa sem nota. */
  reset(): void;
  /**
   * Link ou chave digitado e ainda não lido: avisa e devolve true (o gasto não sai sem a nota
   * que o caixa colou).
   */
  blockUnreadCode(): boolean;
}

type ImportFields = Pick<
  InvoiceReaderState,
  | 'code'
  | 'setCode'
  | 'importing'
  | 'openImport'
  | 'closeImport'
  | 'blockUnreadCode'
>;

const UNREAD_CODE =
  'Leia a nota antes de salvar o gasto (Enter no campo ou a tecla Ler), ou apague o link';

/** As opções de importar: o código colado, aberto ou fechado, e o erro e a leitura em curso. */
function useImportPanel(): ImportFields & { submitting: SubmitState } {
  const [code, setCode] = useState('');
  const [importing, setImporting] = useState(false);
  const submitting = useSubmitState();
  const closeImport = () => {
    setImporting(false);
    setCode('');
    submitting.setError(null);
  };
  const blockUnreadCode = () => {
    if (!code.trim()) return false;
    submitting.setError(UNREAD_CODE);
    return true;
  };
  const openImport = () => setImporting(true);
  return {
    code,
    setCode,
    importing,
    openImport,
    closeImport,
    blockUnreadCode,
    submitting,
  };
}

interface ReadContext {
  invoices: InvoiceApi;
  expenseId: number | null;
  submitting: SubmitState;
  /** Nota lida: guarda o rascunho, fecha as opções e preenche o formulário. */
  apply(read: InvoicePreview, draft: InvoiceDraft): void;
}

function readContextOf(
  args: UseInvoiceReaderArgs,
  closeImport: () => void,
  submitting: SubmitState,
  setDraft: (draft: InvoiceDraft) => void,
): ReadContext {
  const apply = (read: InvoicePreview, draft: InvoiceDraft) => {
    setDraft(draft);
    closeImport();
    args.onRead(read);
  };
  const expenseId = args.editing?.id ?? null;
  return { invoices: args.invoices, expenseId, submitting, apply };
}

/** Pede a prévia e, lida a nota, fecha as opções; uma recusa as deixa abertas. */
async function readWith(
  ctx: ReadContext,
  preview: () => Promise<InvoicePreview>,
  draftOf: (read: InvoicePreview) => InvoiceDraft,
): Promise<void> {
  await ctx.submitting.run(async () => {
    const read = await preview();
    ctx.apply(read, draftOf(read));
  });
}

async function readTypedCode(ctx: ReadContext, code: string): Promise<void> {
  const typed = code.trim();
  if (!typed)
    return ctx.submitting.setError(
      'Cole o link do QR Code ou digite a chave da nota',
    );
  await readWith(
    ctx,
    () => ctx.invoices.preview(typed, ctx.expenseId),
    (preview) => readInvoiceDraft(typed, preview),
  );
}

async function readSavedPage(ctx: ReadContext, file: File): Promise<void> {
  const problem = invoiceFileProblem(file);
  if (problem) return ctx.submitting.setError(problem);
  let html = '';
  await readWith(
    ctx,
    async () => {
      html = await file.text();
      return ctx.invoices.previewPage(html, ctx.expenseId);
    },
    (preview) => readInvoiceDraft(preview.invoice.accessKey, preview, html),
  );
}

/**
 * A nota do gasto: lê o link ou a chave na SEFAZ ou o HTML salvo (pela API) e guarda a nota
 * lida, a do gasto em edição ou a decisão de tirar a nota.
 *
 * @example const reader = useInvoiceReader({ invoices, editing, onRead: form.fillFromInvoice });
 */
export function useInvoiceReader(
  args: UseInvoiceReaderArgs,
): InvoiceReaderState {
  const { submitting, ...fields } = useImportPanel();
  const [draft, setDraft] = useState(() => initialInvoiceDraft(args.editing));
  const ctx = readContextOf(args, fields.closeImport, submitting, setDraft);
  return {
    ...fields,
    draft,
    error: submitting.error,
    reading: submitting.busy,
    read: () => readTypedCode(ctx, fields.code),
    importFile: (file) => readSavedPage(ctx, file),
    remove: () => setDraft(withoutInvoice(args.editing)),
    setOutside: (marks) =>
      setDraft((current) => withOutsideMarks(current, marks)),
    reset: () => {
      setDraft({ kind: 'none' });
      fields.closeImport();
    },
  };
}
