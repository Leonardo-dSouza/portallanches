import { SAMPLE_PAGE, type FixturePage } from '../nfce/nfce-page.fixture.js';

/**
 * Cupom sintético com desconto em 4 de 8 itens, no formato do cupom real de 2026-12-19 que pediu o
 * desconto por item (sem CNPJ, chave ou código reais: o repositório é público). Itens somam 264,04;
 * desconto da nota 9,36 (2,40 + 2,16 + 2,40 + 2,40 nas posições 1, 2, 4 e 5); a pagar 254,68.
 */
export const COUPON_NOTE_DISCOUNT = '9.36';
export const COUPON_AMOUNT_DUE = '254.68';
export const COUPON_ITEMS_TOTAL = '264.04';

export interface CouponItem {
  position: number;
  code: string;
  description: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  total: string;
  discount: string;
}

export const COUPON_ITEMS: readonly CouponItem[] = [
  {
    position: 1,
    code: '1000000000011',
    description: 'AGUA TONICA LATA 350ML',
    quantity: '6',
    unit: 'UN',
    unitPrice: '2.29',
    total: '13.74',
    discount: '2.40',
  },
  {
    position: 2,
    code: '1000000000028',
    description: 'REF PET 1L COLA',
    quantity: '6',
    unit: 'UN',
    unitPrice: '7.15',
    total: '42.90',
    discount: '2.16',
  },
  {
    position: 3,
    code: '1000000000035',
    description: 'GRANOLA TRADICIONAL 1KG',
    quantity: '1',
    unit: 'UN',
    unitPrice: '25.9',
    total: '25.90',
    discount: '0.00',
  },
  {
    position: 4,
    code: '1000000000042',
    description: 'AGUA MINERAL 500ML',
    quantity: '12',
    unit: 'UN',
    unitPrice: '1.99',
    total: '23.88',
    discount: '2.40',
  },
  {
    position: 5,
    code: '1000000000059',
    description: 'COPO DESCARTAVEL 200ML CX',
    quantity: '1',
    unit: 'UN',
    unitPrice: '45.49',
    total: '45.49',
    discount: '2.40',
  },
  {
    position: 6,
    code: '1000000000066',
    description: 'QUEIJO MUSSARELA KG',
    quantity: '1.248',
    unit: 'KG',
    unitPrice: '19.9',
    total: '24.84',
    discount: '0.00',
  },
  {
    position: 7,
    code: '1000000000073',
    description: 'CERVEJA LATA 350ML',
    quantity: '12',
    unit: 'UN',
    unitPrice: '3.05',
    total: '36.60',
    discount: '0.00',
  },
  {
    position: 8,
    code: '1000000000080',
    description: 'BACON FATIADO KG',
    quantity: '1',
    unit: 'UN',
    unitPrice: '50.69',
    total: '50.69',
    discount: '0.00',
  },
];

/** Os itens do cupom só com os descontos das posições dadas (o resto com 0,00). */
export function couponWithDiscountsOn(
  positions: number[],
): { position: number; total: string; discount: string }[] {
  return COUPON_ITEMS.map(({ position, total, discount }) => ({
    position,
    total,
    discount: positions.includes(position) ? discount : '0.00',
  }));
}

const withComma = (value: string): string => value.replace('.', ',');

/** A página da SEFAZ do cupom: só o desconto da nota, nada por item (a mesma chave da de exemplo). */
export const COUPON_PAGE: FixturePage = {
  ...SAMPLE_PAGE,
  items: COUPON_ITEMS.map((item) => ({
    description: item.description,
    code: item.code,
    quantity: withComma(item.quantity),
    unit: item.unit,
    unitPrice: withComma(item.unitPrice),
    total: withComma(item.total),
  })),
  itemsTotal: withComma(COUPON_ITEMS_TOTAL),
  discount: withComma(COUPON_NOTE_DISCOUNT),
  amountDue: withComma(COUPON_AMOUNT_DUE),
  payments: [{ label: 'Dinheiro', amount: withComma(COUPON_AMOUNT_DUE) }],
};
