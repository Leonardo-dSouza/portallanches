import { discountField, orderDiscountFields } from './discount-request';
import type { DraftDiscount } from './draft-discount';
import { NO_DISCOUNT } from './order-discount-totals';

const SAVED: DraftDiscount = {
  from: 'saved',
  kind: 'GIFT',
  amount: '22.00',
  base: 1,
};

describe('discountField', () => {
  it('a escolha nova vai inteira; o brinde, sem valor', () => {
    expect(
      discountField({ from: 'typed', kind: 'COST', value: '5.49' }, false),
    ).toEqual({ discount: { kind: 'COST', value: '5.49' } });
    expect(
      discountField({ from: 'typed', kind: 'GIFT', value: null }, true),
    ).toEqual({ discount: { kind: 'GIFT' } });
  });

  it('o salvo que ficou vai ausente; o que saiu vai null', () => {
    expect(discountField(SAVED, true)).toEqual({});
    expect(discountField(null, true)).toEqual({ discount: null });
    expect(discountField(undefined, false)).toEqual({});
  });
});

describe('orderDiscountFields', () => {
  it('motivo e liberação só quando há', () => {
    expect(orderDiscountFields(undefined)).toEqual({});
    expect(
      orderDiscountFields({
        ...NO_DISCOUNT,
        reason: ' aniversário ',
        releaseId: 'abc',
      }),
    ).toEqual({ discountReason: 'aniversário', discountReleaseId: 'abc' });
  });

  it('num pedido que já tinha, o motivo apagado vai null', () => {
    expect(
      orderDiscountFields({ ...NO_DISCOUNT, order: SAVED, saved: true }),
    ).toEqual({ discountReason: null });
  });
});
