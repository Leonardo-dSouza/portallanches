import { describe, expect, it } from 'vitest';
import type { SaleMenuItem } from '../api/types';
import { stockShortfallOnAdd } from './stock-precheck';

const item = (overrides: Partial<SaleMenuItem> = {}): SaleMenuItem => ({
  id: 6,
  name: 'Coca Cola 2l',
  menuNumber: null,
  categoryId: 4,
  categoryName: 'Refrigerantes',
  addonCategoryId: null,
  choiceCategoryId: null,
  sortOrder: 0,
  salePrice: '12.00',
  ifoodPrice: null,
  stockLeft: 0,
  stockSupplies: [
    {
      supplyId: 176,
      supplyName: 'Coca Cola 2l',
      available: '0',
      perUnit: '1',
    },
  ],
  removables: [],
  bundleItems: [],
  ...overrides,
});

describe('stockShortfallOnAdd', () => {
  it('lista o insumo quando o saldo não cobre o item ao entrar no pedido', () => {
    expect(stockShortfallOnAdd(item(), 1, 0, 0)).toEqual([
      {
        supplyId: 176,
        supplyName: 'Coca Cola 2l',
        available: '0',
        needed: '1',
      },
    ]);
  });

  // Revisão de 2026-12-02: com o saldo bom (sem stockLeft) o aviso também vem ao lançar.
  it('avisa com o saldo bom quando a quantidade lançada passa do saldo', () => {
    const healthy = item({
      stockLeft: null,
      stockSupplies: [
        {
          supplyId: 176,
          supplyName: 'Coca Cola 2l',
          available: '5',
          perUnit: '1',
        },
      ],
    });
    expect(stockShortfallOnAdd(healthy, 10, 0, 0)).toEqual([
      {
        supplyId: 176,
        supplyName: 'Coca Cola 2l',
        available: '5',
        needed: '10',
      },
    ]);
    expect(stockShortfallOnAdd(healthy, 5, 0, 0)).toEqual([]);
  });

  it('devolve vazio quando stockSupplies é vazio ou saldo cobre', () => {
    expect(
      stockShortfallOnAdd(
        item({ stockLeft: null, stockSupplies: [] }),
        2,
        0,
        0,
      ),
    ).toEqual([]);

    const coca600 = item({
      id: 5,
      name: 'Coca Cola 600ml',
      stockLeft: 2,
      stockSupplies: [
        {
          supplyId: 175,
          supplyName: 'Coca Cola 600ml',
          available: '2',
          perUnit: '1',
        },
      ],
    });
    expect(stockShortfallOnAdd(coca600, 2, 0, 0)).toEqual([]);
    expect(stockShortfallOnAdd(coca600, 1, 2, 0)).toEqual([
      {
        supplyId: 175,
        supplyName: 'Coca Cola 600ml',
        available: '2',
        needed: '3',
      },
    ]);
  });

  it('desconta o que o pedido salvo já tinha baixado na edição', () => {
    expect(stockShortfallOnAdd(item(), 1, 0, 1)).toEqual([]);
    expect(stockShortfallOnAdd(item(), 1, 1, 1)).toEqual([
      {
        supplyId: 176,
        supplyName: 'Coca Cola 2l',
        available: '0',
        needed: '1',
      },
    ]);
  });

  it('compara em milésimos e formata available e needed sem zeros à direita', () => {
    const porcao = item({
      stockLeft: 1,
      stockSupplies: [
        {
          supplyId: 40,
          supplyName: 'Batata palha',
          available: '0.500',
          perUnit: '0.250',
        },
      ],
    });
    expect(stockShortfallOnAdd(porcao, 2, 0, 0)).toEqual([]);
    expect(stockShortfallOnAdd(porcao, 3, 0, 0)).toEqual([
      {
        supplyId: 40,
        supplyName: 'Batata palha',
        available: '0.5',
        needed: '0.75',
      },
    ]);
  });
});
