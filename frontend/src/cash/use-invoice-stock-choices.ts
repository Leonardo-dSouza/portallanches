import { useState } from 'react';
import type { InvoiceStockCandidate } from '../api/invoice-types';
import type { InvoiceStockChoice } from '../api/types';
import type {
  InvoiceStockChoiceState,
  InvoiceStockMap,
} from './ExpenseInvoiceSection';
import type { StockConfirmEntry } from './ExpenseStockConfirm';
import { stockConfirmLabels } from './invoice-stock-groups';

/** O que vai para o estoque ao salvar o gasto, e as linhas da janela de confirmação. */
export interface InvoiceStockSelection {
  invoiceStock?: InvoiceStockChoice[];
  confirmEntries: StockConfirmEntry[];
}

/** As marcas "entra no estoque" (e a validade) dos itens da nota no gasto. */
export interface InvoiceStockChoices {
  choices: InvoiceStockMap;
  /** Nota lida (ou estoque guardado buscado): todos marcados no caixa ao vivo, nenhum no atrasado. */
  startWith(candidates: readonly InvoiceStockCandidate[]): void;
  update(position: number, patch: Partial<InvoiceStockChoiceState>): void;
  clear(): void;
  selectionOf(eligible: InvoiceStockCandidate[]): InvoiceStockSelection;
}

function initialInvoiceStockMap(
  candidates: readonly InvoiceStockCandidate[],
  defaultChecked: boolean,
): InvoiceStockMap {
  const map: InvoiceStockMap = {};
  for (const candidate of candidates) {
    map[candidate.position] = { checked: defaultChecked, expiresOn: '' };
  }
  return map;
}

function selectedInvoiceStock(
  eligible: InvoiceStockCandidate[],
  choices: InvoiceStockMap,
  defaultChecked: boolean,
): InvoiceStockSelection {
  const chosen = eligible.filter(
    (c) => (choices[c.position]?.checked ?? defaultChecked) === true,
  );
  if (chosen.length === 0) return { confirmEntries: [] };
  return {
    invoiceStock: chosen.map((c) => ({
      position: c.position,
      expiresOn: choices[c.position]?.expiresOn || null,
    })),
    confirmEntries: stockConfirmLabels(chosen),
  };
}

/**
 * Estado das marcas de estoque da nota; item sem marca vale o padrão (`isLive`).
 *
 * @example const stock = useInvoiceStockChoices(isLive); stock.startWith(preview.stockCandidates);
 */
export function useInvoiceStockChoices(isLive: boolean): InvoiceStockChoices {
  const [choices, setChoices] = useState<InvoiceStockMap>({});
  return {
    choices,
    startWith: (candidates) =>
      setChoices(initialInvoiceStockMap(candidates, isLive)),
    update: (position, patch) =>
      setChoices((current) => ({
        ...current,
        [position]: {
          ...(current[position] ?? { checked: isLive, expiresOn: '' }),
          ...patch,
        },
      })),
    clear: () => setChoices({}),
    selectionOf: (eligible) => selectedInvoiceStock(eligible, choices, isLive),
  };
}
