import type { DraftChoices } from './domain/draft-choices.js';
import { nfcePageHtml, SAVED_PAGE } from '../nfce/nfce-page.fixture.js';
import type { NfceInvoice } from '../nfce/nfce-invoice.js';
import { readSavedNfcePage } from '../nfce/nfce-saved-page.js';

/** A nota de exemplo: 1. Bacon 49,24; 2. Ref cola 41,88; 3. Caixa térmica 1.234,50; desconto 5,62. */
export const sampleInvoice = (
  change: Partial<NfceInvoice> = {},
): NfceInvoice => ({
  ...readSavedNfcePage(nfcePageHtml(SAVED_PAGE)),
  ...change,
});

export const choicesOf = (
  change: Partial<DraftChoices> = {},
): DraftChoices => ({
  outsidePositions: [],
  itemDiscounts: [],
  excludedStock: [],
  expenseTypeId: 3,
  description: 'Mercado Exemplo',
  businessDate: '2026-12-23',
  ...change,
});
