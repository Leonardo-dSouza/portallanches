import { TYPED_MONEY, typedMoney } from './typed-money.js';

describe('typedMoney', () => {
  it.each([
    ['35', '35.00'],
    ['5,5', '5.50'],
    ['5.25', '5.25'],
    ['1.234', '1234.00'],
    ['1.234,50', '1234.50'],
    ['007', '7.00'],
  ])('%s vira %s', (typed, money) => {
    expect(typedMoney(typed)).toBe(money);
    expect(new RegExp(`^(?:${TYPED_MONEY})$`).test(typed)).toBe(true);
  });

  it.each(['5,555', '1.2345', '123456789', '-5'])(
    'o formato não aceita %s',
    (typed) => {
      expect(new RegExp(`^(?:${TYPED_MONEY})$`).test(typed)).toBe(false);
    },
  );
});
