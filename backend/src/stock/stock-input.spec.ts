import { parseStockCountInput } from './stock-input.js';

describe('parseStockCountInput', () => {
  it('quantidade só em COUNTED, e zero vale', () => {
    expect(
      parseStockCountInput({
        items: [
          { supplyId: 1, status: 'COUNTED', quantity: 0 },
          { supplyId: 2, status: 'NOT_COUNTED', quantity: 99 },
          { supplyId: 3, status: 'NEEDS_PURCHASE' },
        ],
      }),
    ).toEqual([
      { supplyId: 1, status: 'COUNTED', quantity: '0' },
      { supplyId: 2, status: 'NOT_COUNTED', quantity: null },
      { supplyId: 3, status: 'NEEDS_PURCHASE', quantity: null },
    ]);
  });

  it.each([
    [{ items: [] }, /"items"/],
    [{ items: [{ supplyId: 1, status: 'COUNTED' }] }, /items\[0\]\.quantity/],
    [{ items: [{ supplyId: 1, status: 'TALVEZ' }] }, /items\[0\]\.status/],
    [
      {
        items: [
          { supplyId: 1, status: 'NOT_COUNTED' },
          { supplyId: 1, status: 'NEEDS_PURCHASE' },
        ],
      },
      /Insumo 1 aparece mais de uma vez/,
    ],
  ])('rejeita %j', (body, message) => {
    expect(() => parseStockCountInput(body)).toThrow(message);
  });
});
