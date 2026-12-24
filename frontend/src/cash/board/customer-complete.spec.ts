import type { Customer } from '../../api/types';
import { EMPTY_ORDER_FORM } from '../order-form-values';
import { customerComplete } from './customer-complete';

const MARINA = {
  ...EMPTY_ORDER_FORM,
  type: 'DELIVERY' as const,
  customerName: 'Marina',
  street: 'Rua das Flores',
  houseNumber: '120',
  neighborhood: 'Centro',
  fee: '5,00',
};

describe('customerComplete', () => {
  it('tudo preenchido: cabe no resumo', () => {
    expect(customerComplete({ values: MARINA, customerChoices: [] })) //
      .toBe(true);
  });

  it.each(['customerName', 'street', 'houseNumber', 'neighborhood', 'fee'])(
    'sem %s os campos ficam abertos',
    (field) => {
      const values = { ...MARINA, [field]: ' ' };
      expect(customerComplete({ values, customerChoices: [] })).toBe(false);
    },
  );

  it('com homônimos para escolher, os campos ficam abertos', () => {
    const choices = [{ id: 1 }, { id: 2 }] as Customer[];
    expect(customerComplete({ values: MARINA, customerChoices: choices })) //
      .toBe(false);
  });
});
