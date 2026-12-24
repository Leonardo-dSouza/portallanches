import { nightOrder } from '../../test-support/board-night';
import { FIADO_METHOD } from '../../test-support/fake-fiado';
import { DINHEIRO, PIX, ZONES } from '../../test-support/order-form-fixtures';
import { cardPaymentText, cardPlaceText, clockText } from './card-text';

const DAY = { paymentMethods: [DINHEIRO, PIX, FIADO_METHOD], zones: ZONES };
const payment = (fields: Parameters<typeof nightOrder>[2]) =>
  cardPaymentText(nightOrder(1, 5, fields), DAY);

describe('cardPaymentText', () => {
  it('entrega: a forma, com o troco ou o "pago"', () => {
    const type = 'DELIVERY';
    const paymentMethodId = DINHEIRO.id;
    expect(payment({ type, paymentMethodId })).toBe('Dinheiro');
    expect(payment({ type, paymentMethodId, changeFor: '150.00' })).toBe(
      'Dinheiro, troco p/ 150',
    );
    expect(payment({ type, paymentMethodId: PIX.id, prepaid: true })).toBe(
      'PIX, pago',
    );
  });

  it('balcão pago; dividido diz cada parte', () => {
    expect(payment({ paymentMethodId: PIX.id })).toBe('PIX, pago');
    const paymentParts = [
      { paymentMethodId: PIX.id, paymentMode: null, amount: '5.00' },
      { paymentMethodId: DINHEIRO.id, paymentMode: null, amount: '15.00' },
    ];
    expect(payment({ paymentMethodId: PIX.id, paymentParts })).toMatch(
      /PIX.*5,00 \+ Dinheiro.*15,00/,
    );
  });
});

describe('cardPlaceText', () => {
  it('bairro, comer aqui ou viagem, e o número do iFood', () => {
    const place = (fields: Parameters<typeof nightOrder>[2]) =>
      cardPlaceText(nightOrder(1, 5, fields), DAY);
    expect(place({ type: 'DELIVERY', deliveryZoneId: 1 })).toBe('Monterrey');
    expect(place({ diningOption: 'EAT_IN' })).toBe('comer aqui');
    expect(place({ diningOption: 'TAKEAWAY' })).toBe('viagem');
    expect(
      place({ type: 'IFOOD', ifoodCode: '4821', customerName: 'Ana' }),
    ).toBe('nº 4821, Ana');
    expect(place({ type: 'IFOOD' })).toBe('');
  });
});

describe('clockText', () => {
  it('a hora de Brasília no jeito falado', () => {
    expect(clockText('2026-09-22T23:25:00Z')).toBe('20h25');
  });
});
