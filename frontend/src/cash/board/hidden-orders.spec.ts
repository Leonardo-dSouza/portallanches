import { hiddenOrders } from './hidden-orders';

/** Três fileiras de 200 px, dois cartões por fileira; os dois primeiros atrasados. */
const CARDS = [0, 0, 200, 200, 400, 400].map((top, index) => ({
  top,
  height: 190,
  late: index < 2,
}));

describe('hiddenOrders', () => {
  it('tudo à vista: nada escondido', () => {
    expect(hiddenOrders(CARDS, { top: 0, height: 600 })).toEqual({
      above: 0,
      below: 0,
      lateAbove: 0,
    });
  });

  it('rolado uma fileira: 2 acima, os 2 atrasados', () => {
    expect(hiddenOrders(CARDS, { top: 200, height: 400 })).toEqual({
      above: 2,
      below: 0,
      lateAbove: 2,
    });
  });

  it('acima conta quando a faixa do tempo some, mesmo com as teclas à vista', () => {
    expect(hiddenOrders(CARDS, { top: 40, height: 600 }).above).toBe(2);
    expect(hiddenOrders(CARDS, { top: 5, height: 600 }).above).toBe(0);
  });

  it('abaixo conta quando mais da metade do cartão não aparece', () => {
    expect(hiddenOrders(CARDS, { top: 0, height: 450 }).below).toBe(2);
    expect(hiddenOrders(CARDS, { top: 0, height: 520 }).below).toBe(0);
  });
});
