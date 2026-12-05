import { describe, expect, it } from 'vitest';
import type { InvoiceStockCandidate } from '../api/invoice-types';
import {
  groupStockCandidates,
  stockConfirmLabels,
} from './invoice-stock-groups';

const coca = (position: number, quantity = '1'): InvoiceStockCandidate => ({
  position,
  supplyId: 54,
  supplyName: 'Coca-Cola 600ml',
  quantity,
  countUnit: 'un',
});
const zero = (position: number, quantity = '1'): InvoiceStockCandidate => ({
  position,
  supplyId: 55,
  supplyName: 'Coca-Cola Zero 600ml',
  quantity,
  countUnit: 'un',
});

// Nota 83 do Assaí (2026-12-04): cada garrafa numa linha, e a tela repetia "Coca-Cola 600ml (1 un)".
const ASSAI = [
  ...[15, 16, 17, 18, 19, 20].map((p) => coca(p)),
  zero(21),
  zero(22),
  zero(23, '4'),
];

describe('groupStockCandidates', () => {
  it('junta as linhas do mesmo insumo somando a quantidade, na ordem da nota', () => {
    expect(groupStockCandidates(ASSAI)).toEqual([
      {
        supplyId: 54,
        supplyName: 'Coca-Cola 600ml',
        countUnit: 'un',
        quantity: '6',
        positions: [15, 16, 17, 18, 19, 20],
      },
      {
        supplyId: 55,
        supplyName: 'Coca-Cola Zero 600ml',
        countUnit: 'un',
        quantity: '6',
        positions: [21, 22, 23],
      },
    ]);
  });

  it('soma quantidades com casas decimais sem erro de ponto flutuante', () => {
    const bacon = (position: number, quantity: string) => ({
      ...coca(position, quantity),
      supplyId: 9,
      supplyName: 'Bacon',
      countUnit: 'kg',
    });
    expect(
      groupStockCandidates([bacon(1, '0.1'), bacon(2, '0.2')])[0],
    ).toMatchObject({ quantity: '0.3' });
  });
});

describe('stockConfirmLabels', () => {
  it('a confirmação diz uma vez cada insumo com o total', () => {
    expect(stockConfirmLabels(ASSAI)).toEqual([
      { label: '6 Coca-Cola 600ml' },
      { label: '6 Coca-Cola Zero 600ml' },
    ]);
  });
});
