import type {
  ExpenseInvoiceDetail,
  ExpenseInvoiceSummary,
  InvoiceItem,
  InvoicePreview,
  InvoiceView,
} from '../api/invoice-types';

// Nota sintética (o repositório é público): mercado e chave de exemplo.
export const INVOICE_KEY = '35261011222333000181650010000012341123456780';
export const INVOICE_LINK = `https://www.nfce.fazenda.sp.gov.br/qrcode?p=${INVOICE_KEY}|2|1|1|ABC123`;

export const INVOICE_PREVIEW: InvoicePreview = {
  vendorName: 'Exemplo',
  suggestion: null,
  outsidePositions: [],
  invoice: {
    accessKey: INVOICE_KEY,
    issuerName: 'MERCADO EXEMPLO LTDA',
    issuerCnpj: '11222333000181',
    number: 25767,
    series: 12,
    issuedAt: '2026-09-22T20:14:11.000Z',
    itemsTotal: '66.71',
    discount: '1.80',
    amountDue: '64.91',
    paymentLabel: 'Cartão de Crédito',
    items: [
      {
        position: 1,
        code: '1128810',
        description: 'BACON EXEMPLO kg',
        quantity: '1.248',
        unit: 'Kg',
        unitPrice: '19.9',
        total: '24.83',
      },
      {
        position: 2,
        code: '7890000000017',
        description: 'REF COLA 350ML',
        quantity: '12',
        unit: 'UN',
        unitPrice: '3.49',
        total: '41.88',
      },
    ],
  },
};

/** Resumo da nota de exemplo como vem na lista de gastos. */
export function invoiceSummaryOf(id: number): ExpenseInvoiceSummary {
  const { invoice, vendorName } = INVOICE_PREVIEW;
  return {
    id,
    vendorName,
    issuedAt: invoice.issuedAt,
    itemCount: invoice.items.length,
    outsideItemCount: 0,
    outsideTotal: '0.00',
    amountDue: invoice.amountDue,
    discount: invoice.discount,
    businessDiscount: invoice.discount,
  };
}

/** Nota de exemplo presa ao gasto `expenseId`, lançado com `expenseAmount`. */
export function invoiceDetailOf(
  id: number,
  expenseId: number,
  expenseAmount: string,
): ExpenseInvoiceDetail {
  const { issuerName, ...invoice } = INVOICE_PREVIEW.invoice;
  return {
    ...invoice,
    id,
    vendorName: INVOICE_PREVIEW.vendorName,
    legalName: issuerName,
    businessDiscount: invoice.discount,
    expenseId,
    expenseAmount,
    closingId: 10,
  };
}

/** Linha do cupom sintético com o desconto digitado do item (2026-12-19). */
function couponItem(
  position: number,
  description: string,
  sale: { quantity: string; unit: string; unitPrice: string; total: string },
  discount: string,
): InvoiceItem {
  return {
    position,
    code: `10000000000${String(position).padStart(2, '0')}`,
    description,
    ...sale,
    discount,
  };
}

/**
 * Cupom sintético com desconto em 4 de 8 itens (o mesmo do backend, `discounted-coupon.fixture.ts`):
 * itens somam 264,04; desconto da nota 9,36 (2,40 + 2,16 + 2,40 + 2,40 nas posições 1, 2, 4 e 5).
 */
export const COUPON_NOTE_DISCOUNT = '9.36';

export const COUPON_ITEMS: InvoiceItem[] = [
  couponItem(
    1,
    'AGUA TONICA LATA 350ML',
    { quantity: '6', unit: 'UN', unitPrice: '2.29', total: '13.74' },
    '2.40',
  ),
  couponItem(
    2,
    'REF PET 1L COLA',
    { quantity: '6', unit: 'UN', unitPrice: '7.15', total: '42.90' },
    '2.16',
  ),
  couponItem(
    3,
    'GRANOLA TRADICIONAL 1KG',
    { quantity: '1', unit: 'UN', unitPrice: '25.9', total: '25.90' },
    '0.00',
  ),
  couponItem(
    4,
    'AGUA MINERAL 500ML',
    { quantity: '12', unit: 'UN', unitPrice: '1.99', total: '23.88' },
    '2.40',
  ),
  couponItem(
    5,
    'COPO DESCARTAVEL 200ML CX',
    { quantity: '1', unit: 'UN', unitPrice: '45.49', total: '45.49' },
    '2.40',
  ),
  couponItem(
    6,
    'QUEIJO MUSSARELA KG',
    { quantity: '1.248', unit: 'KG', unitPrice: '19.9', total: '24.84' },
    '0.00',
  ),
  couponItem(
    7,
    'CERVEJA LATA 350ML',
    { quantity: '12', unit: 'UN', unitPrice: '3.05', total: '36.60' },
    '0.00',
  ),
  couponItem(
    8,
    'BACON FATIADO KG',
    { quantity: '1', unit: 'UN', unitPrice: '50.69', total: '50.69' },
    '0.00',
  ),
];

/** Os descontos do cupom digitados, como o front manda (`itemDiscounts`). */
export const COUPON_DISCOUNTS = COUPON_ITEMS.filter(
  (item) => item.discount !== '0.00',
).map((item) => ({
  position: item.position,
  discount: item.discount ?? '0.00',
}));

/**
 * O cupom aberto na janela da nota: `saved` = como gravado (com os descontos dos itens); sem ele,
 * como a SEFAZ mostra (sem desconto por item, o caixa digita do papel).
 */
export function couponInvoiceView(saved = false): InvoiceView {
  return {
    accessKey: INVOICE_KEY,
    vendorName: 'Exemplo',
    legalName: 'MERCADO EXEMPLO LTDA',
    issuerCnpj: '11222333000181',
    number: 113,
    series: 1,
    issuedAt: '2026-12-19T15:00:00.000Z',
    itemsTotal: '264.04',
    discount: COUPON_NOTE_DISCOUNT,
    amountDue: '254.68',
    paymentLabel: 'Cartão de Débito',
    items: saved
      ? COUPON_ITEMS
      : COUPON_ITEMS.map(({ discount: _typed, ...item }) => item),
    expenseAmount: null,
  };
}

/** Link de exemplo do cupom com desconto por item. */
export const COUPON_LINK = `https://www.nfce.fazenda.sp.gov.br/qrcode?p=${INVOICE_KEY.replace('1234', '0113')}|2|1|1|DEF456`;

/** O cupom como a SEFAZ mostra na prévia: sem o desconto de cada item. */
export const COUPON_PREVIEW: InvoicePreview = {
  vendorName: 'Exemplo',
  suggestion: null,
  outsidePositions: [],
  invoice: (({
    vendorName: _v,
    legalName,
    expenseAmount: _e,
    businessDiscount: _b,
    ...view
  }) => ({
    ...view,
    issuerName: legalName,
  }))(couponInvoiceView()),
};
