import { describe, expect, it } from 'vitest';
import type { Supply } from '../api/types';
import {
  emptyExpenseItemDraft,
  type ExpenseItemDraft,
} from './expense-form-values';
import {
  duplicateAt,
  packageOptionsOf,
  removeAt,
  supplyChangePatch,
  supplyOfRow,
  updateAt,
} from './expense-item-rows';

const supply = (
  id: number,
  name: string,
  deductOnSale: boolean,
  packages: Supply['packages'] = [],
): Supply => ({
  id,
  name,
  countUnit: 'un',
  minStock: null,
  unitCost: null,
  deductOnSale,
  dailyCount: false,
  sectionId: null,
  saleProduct: null,
  active: true,
  packages,
});

const COCA = supply(13, 'Coca Cola 2L', true, [
  { name: 'fardo', quantity: '6' },
]);
const PALHA = supply(12, 'Batata Palha', false);
const PAO = supply(10, 'Pão de Hambúrguer', true);
const SUPPLIES = [COCA, PALHA, PAO];

const row = (fields: Partial<ExpenseItemDraft>): ExpenseItemDraft => ({
  ...emptyExpenseItemDraft(true),
  ...fields,
});

describe('linhas dos itens do gasto', () => {
  it('updateAt troca só a linha pedida', () => {
    const items = [row({ amount: '1' }), row({ amount: '2' })];
    expect(
      updateAt(items, 1, { amount: '33,00' }).map((i) => i.amount),
    ).toEqual(['1', '33,00']);
  });

  it('"+ outra validade" copia insumo e embalagem logo abaixo, sem quantidade nem valor', () => {
    const items = [
      row({
        supplyId: 13,
        supplyQuery: 'Coca Cola 2L',
        packageName: 'fardo',
        typedAmount: '2',
        expiresOn: '2026-10-01',
        amount: '40',
        lockedStock: true,
      }),
      row({ supplyQuery: 'Pão' }),
    ];
    const copied = duplicateAt(items, 0);

    expect(copied).toHaveLength(3);
    expect(copied[1]).toMatchObject({
      supplyId: 13,
      packageName: 'fardo',
      typedAmount: '',
      expiresOn: '',
      amount: '',
      lockedStock: false,
    });
    expect(copied[2].supplyQuery).toBe('Pão');
  });

  it('removeAt tira só a linha pedida', () => {
    const items = [row({ amount: '1' }), row({ amount: '2' })];
    expect(removeAt(items, 0).map((i) => i.amount)).toEqual(['2']);
  });

  it('o "em" mostra a unidade base e cada embalagem com o quanto ela tem', () => {
    expect(packageOptionsOf(undefined)).toEqual([{ value: '', label: 'un' }]);
    expect(packageOptionsOf(COCA)).toEqual([
      { value: '', label: 'un' },
      { value: 'fardo', label: 'fardo (6 un)' },
    ]);
  });

  it('o insumo da linha vem do id gravado ou, digitando, do nome', () => {
    expect(
      supplyOfRow(row({ supplyId: 10, supplyQuery: 'outro' }), SUPPLIES),
    ).toBe(PAO);
    expect(supplyOfRow(row({ supplyQuery: 'batata palha' }), SUPPLIES)).toBe(
      PALHA,
    );
    expect(supplyOfRow(row({ supplyQuery: 'nada' }), SUPPLIES)).toBeUndefined();
  });
});

describe('supplyChangePatch', () => {
  it('insumo novo que baixa na venda segue o padrão do caixa (ao vivo entra no estoque)', () => {
    const patch = supplyChangePatch(
      row({ enterStock: false }),
      SUPPLIES,
      'Pão de Hambúrguer',
      true,
    );
    expect(patch).toEqual({
      supplyQuery: 'Pão de Hambúrguer',
      supplyId: 10,
      packageName: '',
      enterStock: true,
    });
  });

  it('insumo que não baixa na venda perde validade e estoque', () => {
    const patch = supplyChangePatch(
      row({ expiresOn: '2026-10-01' }),
      SUPPLIES,
      'Batata Palha',
      true,
    );
    expect(patch).toMatchObject({
      supplyId: 12,
      expiresOn: '',
      enterStock: false,
    });
  });

  it('a embalagem fica só se o insumo novo também a tiver', () => {
    const fardo = row({ supplyId: 13, packageName: 'fardo' });
    expect(supplyChangePatch(fardo, SUPPLIES, 'Coca Cola 2L', true)).toEqual({
      supplyQuery: 'Coca Cola 2L',
      supplyId: 13,
      packageName: 'fardo',
    });
    expect(
      supplyChangePatch(fardo, SUPPLIES, 'Pão de Hambúrguer', true).packageName,
    ).toBe('');
  });

  it('texto sem insumo achado só guarda o que foi digitado', () => {
    expect(supplyChangePatch(row({}), SUPPLIES, 'Pã', false)).toEqual({
      supplyQuery: 'Pã',
      supplyId: null,
      packageName: '',
    });
  });
});
