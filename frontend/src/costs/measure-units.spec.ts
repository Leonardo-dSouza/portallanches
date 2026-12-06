import { describe, expect, it } from 'vitest';
import {
  displayMeasure,
  measureOptions,
  sizeFromDescription,
  toCountQuantity,
} from './measure-units';

describe('measureOptions', () => {
  it.each([
    ['kg', ['kg', 'g']],
    ['L', ['L', 'ml']],
    ['un', ['un']],
  ])('insumo em %s aceita %j', (countUnit, expected) => {
    expect(measureOptions(countUnit)).toEqual(expected);
  });
});

describe('toCountQuantity', () => {
  it.each([
    ['500', 'g', '0.5'],
    ['1,6', 'kg', '1.6'],
    ['750', 'ml', '0.75'],
    ['20', 'un', '20'],
    ['1170', 'g', '1.17'],
  ] as const)(
    '%s %s vira %s na unidade do insumo',
    (typed, measure, expected) => {
      expect(toCountQuantity(typed, measure)).toBe(expected);
    },
  );

  // O banco guarda 3 casas (Decimal(10,3)): 0,5 g seria 0,0005 kg.
  it.each([
    ['0', 'kg'],
    ['', 'kg'],
    ['0,5', 'g'],
    ['1,6 kg', 'kg'],
    ['abc', 'un'],
  ] as const)('"%s" %s não vale (bloqueia gravar)', (typed, measure) => {
    expect(toCountQuantity(typed, measure)).toBeNull();
  });
});

describe('displayMeasure', () => {
  it.each([
    ['0.5', 'kg', { typed: '500', measure: 'g' }],
    ['0.144', 'kg', { typed: '144', measure: 'g' }],
    ['1.600', 'kg', { typed: '1,6', measure: 'kg' }],
    ['0.75', 'L', { typed: '750', measure: 'ml' }],
    ['36', 'un', { typed: '36', measure: 'un' }],
  ] as const)('%s %s aparece como %j', (quantity, countUnit, expected) => {
    expect(displayMeasure(quantity, countUnit)).toEqual(expected);
  });
});

describe('sizeFromDescription', () => {
  it.each([
    ['HELLMANNS BAG 1,6kg', 'kg', { quantity: '1.6', measure: 'kg' }],
    ['MAIONESE VIGOR 2.8kg BAG', 'kg', { quantity: '2.8', measure: 'kg' }],
    ['CATCHUP KONSUMO 3.02 kg', 'kg', { quantity: '3.02', measure: 'kg' }],
    ['BATATA PALHA CLUB 500GR', 'kg', { quantity: '500', measure: 'g' }],
    [
      'PACOCA ROLHA GUIMARAES 100X13G',
      'kg',
      { quantity: '1300', measure: 'g' },
    ],
    ['VINAG CAST 5LT COLOR', 'L', { quantity: '5', measure: 'L' }],
    ['COPO 300ML ULTRA TRANS 100UN', 'un', { quantity: '100', measure: 'un' }],
    [
      'REF ANTAR GUARANA LT 350ML PKC/12',
      'un',
      { quantity: '12', measure: 'un' },
    ],
    ['CERV SKOL LT 350ML C/18', 'un', { quantity: '18', measure: 'un' }],
    ['OVOS IANA EXTRA CLASSE A C20', 'un', { quantity: '20', measure: 'un' }],
    ['HAMB FAROESTE 36X56G', 'un', { quantity: '36', measure: 'un' }],
    ['Hamburguer Bov 56g Cx36', 'un', { quantity: '36', measure: 'un' }],
  ] as const)('"%s" (%s) sugere %j', (description, countUnit, expected) => {
    expect(sizeFromDescription(description, countUnit)).toEqual(expected);
  });

  // Nunca sugerir "1 kg" por engano: sem tamanho reconhecível, não sugere nada.
  it.each([
    ['TOMATE kg', 'kg'],
    ['LING CALABRESA SEARA DEF ATC kg', 'kg'],
    ['LEITE COND 395G', 'un'],
    ['P HAM PUL C/GER 420G', 'un'],
    ['DET.LIQ.YPE', 'L'],
  ])('"%s" (%s) não sugere', (description, countUnit) => {
    expect(sizeFromDescription(description, countUnit)).toBeNull();
  });
});
