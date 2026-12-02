import { ConflictException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { STOCK_OUT, stockOutError } from './stock-out.js';

describe('stockOutError', () => {
  it('monta 409 STOCK_OUT com a lista de itens e a mensagem para um item', () => {
    const items = [
      {
        supplyId: 176,
        supplyName: 'Coca-Cola Zero 600ml',
        available: '0',
        needed: '1',
      },
    ];
    const err = stockOutError(items);
    expect(err).toBeInstanceOf(ConflictException);
    expect(err.getStatus()).toBe(409);
    expect(err.getResponse()).toEqual({
      code: STOCK_OUT,
      message:
        'Sem estoque no sistema: Coca-Cola Zero 600ml (tem 0, pedido pede 1). Tire o item ou corrija o saldo.',
      items,
    });
  });

  it('junta dois itens com "; " na mensagem', () => {
    const items = [
      {
        supplyId: 176,
        supplyName: 'Coca-Cola Zero 600ml',
        available: '0',
        needed: '1',
      },
      {
        supplyId: 12,
        supplyName: 'Pão de Hambúrguer',
        available: '1',
        needed: '3',
      },
    ];
    const err = stockOutError(items);
    expect(err.getResponse()).toEqual({
      code: STOCK_OUT,
      message:
        'Sem estoque no sistema: Coca-Cola Zero 600ml (tem 0, pedido pede 1); Pão de Hambúrguer (tem 1, pedido pede 3). Tire o item ou corrija o saldo.',
      items,
    });
  });
});
